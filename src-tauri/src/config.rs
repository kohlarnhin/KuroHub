use crate::storage::{db_get_json, db_set_json};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    /// 国服官服路径（基准源，可填启动器目录或 Wuthering Waves Game 目录）
    pub cn_path: String,
    /// 国际服（Google Play PC）路径（可填启动器目录或 Wuthering Waves Game 目录）
    pub gp_path: String,
    /// WeGame 鸣潮路径（例如 ...\WeGameApps\rail_apps\Wuthering Waves(2002137)）
    pub wegame_path: String,
    /// 国服官方启动器 exe 路径
    pub cn_launcher_exe: String,
    /// Google Play 国际服启动器 exe 路径
    pub gp_launcher_exe: String,
    /// WeGame 客户端 exe 路径
    pub wegame_launcher_exe: String,
    /// 是否启用鸣潮多渠道同步（WeGame / 国际服 GP），默认关闭保持简洁单国服模式
    pub multi_channel_enabled: bool,
    /// 战双帕弥什国服游戏目录（纯国服单渠道）
    pub pgr_path: String,
    /// 战双帕弥什官方启动器 exe 路径（通常与库洛官方启动器共用）
    pub pgr_launcher_exe: String,
    /// 同步模式: "shared_tail_swap" (极致省盘：硬链接+2秒原地尾部切态) | "independent_copy" (免切独立：仅省流量)
    pub sync_mode: String,
    /// 唤起官方启动器后是否自动退出本工具（关闭则保持常驻托盘）
    pub auto_exit_on_launch: bool,
    /// 是否开机自动启动（写入当前用户 HKCU\...\Run，无需管理员权限，默认开启）
    pub auto_start_enabled: bool,
    /// 下载并发连接数（推荐 12~16，加速海外 CDN 吞吐）
    pub download_concurrency: usize,
    /// 可选自定义代理（留空则自动跟随 Windows 系统代理，例如 http://127.0.0.1:7890 或 socks5://127.0.0.1:7890）
    pub custom_proxy: String,
    /// 是否对鸣潮国际服客户端（Client-Win64-Shipping.exe）单独禁用 IPv6（WFP 内核过滤）
    pub gp_block_ipv6: bool,
    /// 上次成功应用国际服 IPv6 拦截时绑定的 Client-Win64-Shipping.exe 路径
    pub gp_block_ipv6_exe: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        let mut cfg = Self {
            cn_path: String::new(),
            gp_path: String::new(),
            wegame_path: String::new(),
            cn_launcher_exe: String::new(),
            gp_launcher_exe: String::new(),
            wegame_launcher_exe: String::new(),
            multi_channel_enabled: false,
            pgr_path: String::new(),
            pgr_launcher_exe: String::new(),
            sync_mode: "shared_tail_swap".to_string(),
            auto_exit_on_launch: false,
            auto_start_enabled: true,
            download_concurrency: 12,
            custom_proxy: String::new(),
            gp_block_ipv6: false,
            gp_block_ipv6_exe: String::new(),
        };
        auto_detect_defaults(&mut cfg);
        cfg
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct AppState {
    /// 当前磁盘逻辑状态: "cn" | "global" | "unknown"
    pub active_disk_state: String,
    pub cn_version: Option<String>,
    pub gp_version: Option<String>,
    pub active_tier: Option<String>,
    pub last_wegame_sync: Option<String>,
    pub last_gp_sync: Option<String>,
    pub tail_patch_count: usize,
    pub shared_pak_bytes: u64,
    pub wegame_linked_files: usize,
    pub wegame_linked_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedPaths {
    pub cn_game_dir: Option<PathBuf>,
    pub gp_launcher_dir: Option<PathBuf>,
    pub gp_game_dir: Option<PathBuf>,
    pub wegame_game_dir: Option<PathBuf>,
}

/// 固定用户目录数据根路径：`C:\Users\<用户名>\KuroHub`（exe 可放任意位置免安装运行，始终读取同一份加密库）
pub fn data_dir() -> PathBuf {
    if let Ok(override_dir) = std::env::var("KUROHUB_DATA_DIR") {
        if !override_dir.trim().is_empty() {
            return PathBuf::from(override_dir.trim());
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        if !profile.trim().is_empty() {
            return PathBuf::from(profile.trim()).join("KuroHub");
        }
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        if !appdata.trim().is_empty() {
            return PathBuf::from(appdata.trim()).join("KuroHub");
        }
    }
    PathBuf::from("KuroHub")
}

pub fn tail_patch_dir() -> PathBuf {
    data_dir().join("tail_patches")
}

pub fn wal_path() -> PathBuf {
    data_dir().join("wal_switch.json")
}

pub fn load_config() -> AppConfig {
    if let Some(mut cfg) = db_get_json::<AppConfig>("core", "config") {
        if cfg.download_concurrency < 2 || cfg.download_concurrency > 24 {
            cfg.download_concurrency = 12;
        }
        if cfg.sync_mode != "shared_tail_swap" && cfg.sync_mode != "independent_copy" {
            cfg.sync_mode = "shared_tail_swap".to_string();
        }
        if cfg.pgr_path.is_empty() || cfg.pgr_launcher_exe.is_empty() {
            auto_detect_pgr_defaults(&mut cfg);
        }
        return cfg;
    }
    let cfg = AppConfig::default();
    let _ = save_config(&cfg);
    cfg
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    db_set_json("core", "config", cfg)
}

pub fn load_state() -> AppState {
    if let Some(st) = db_get_json::<AppState>("core", "state") {
        return st;
    }
    AppState {
        active_disk_state: "cn".to_string(),
        ..Default::default()
    }
}

pub fn save_state(state: &AppState) -> Result<(), String> {
    db_set_json("core", "state", state)
}

/// 解析国服目录：接受外层目录或内层 `Wuthering Waves Game` 目录
pub fn resolve_cn_game_dir(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let p = PathBuf::from(trimmed);
    if p.join("Client").is_dir() || p.join("launcherDownloadConfig.json").is_file() {
        return Some(p);
    }
    let nested = p.join("Wuthering Waves Game");
    if nested.is_dir() {
        return Some(nested);
    }
    let nested2 = p.join("Wuthering Waves").join("Wuthering Waves Game");
    if nested2.is_dir() {
        return Some(nested2);
    }
    Some(p)
}

/// 解析 Google Play 国际服目录：返回 (launcher_root_opt, game_dir)
pub fn resolve_gp_dirs(raw: &str) -> (Option<PathBuf>, Option<PathBuf>) {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return (None, None);
    }
    let p = PathBuf::from(trimmed);
    let fname = p
        .file_name()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    // 如果用户直接选了内层的 `Wuthering Waves Game`
    if fname == "wuthering waves game" || p.join("Client").is_dir() {
        let launcher_dir = p
            .parent()
            .filter(|par| par.join("launcher.exe").is_file() || has_kr_app_conf(par))
            .map(Path::to_path_buf);
        return (launcher_dir, Some(p));
    }

    // 如果用户选了外层 `E:\google play\Wuthering Waves`
    let nested = p.join("Wuthering Waves Game");
    if p.join("launcher.exe").is_file() || has_kr_app_conf(&p) || nested.exists() {
        return (Some(p), Some(nested));
    }

    // 如果用户选了 `E:\google play`
    let sub = p.join("Wuthering Waves");
    if sub.is_dir() {
        return (Some(sub.clone()), Some(sub.join("Wuthering Waves Game")));
    }

    (Some(p.clone()), Some(p.join("Wuthering Waves Game")))
}

/// 解析 WeGame 目录：WeGame 版游戏文件直接位于 `Wuthering Waves(2002137)\` 下（无 Wuthering Waves Game 中间层）
pub fn resolve_wegame_game_dir(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let p = PathBuf::from(trimmed);
    // 如果用户选了 `...\WeGameApps\rail_apps`，自动下探 `Wuthering Waves(2002137)`
    let direct_app = p.join("Wuthering Waves(2002137)");
    if direct_app.is_dir() {
        return Some(direct_app);
    }
    let nested_rail = p.join("rail_apps").join("Wuthering Waves(2002137)");
    if nested_rail.is_dir() {
        return Some(nested_rail);
    }
    Some(p)
}

pub fn resolve_all_paths(cfg: &AppConfig) -> ResolvedPaths {
    let cn_game_dir = resolve_cn_game_dir(&cfg.cn_path);
    let (gp_launcher_dir, gp_game_dir) = resolve_gp_dirs(&cfg.gp_path);
    let wegame_game_dir = resolve_wegame_game_dir(&cfg.wegame_path);
    ResolvedPaths {
        cn_game_dir,
        gp_launcher_dir,
        gp_game_dir,
        wegame_game_dir,
    }
}

pub fn has_kr_app_conf(dir: &Path) -> bool {
    find_kr_app_conf(dir).is_some()
}

/// 在启动器目录下寻找最新版本子目录中的 `Assets\KRApp.conf`
pub fn find_kr_app_conf(launcher_dir: &Path) -> Option<PathBuf> {
    let direct = launcher_dir.join("Assets").join("KRApp.conf");
    if direct.is_file() {
        return Some(direct);
    }
    let entries = fs::read_dir(launcher_dir).ok()?;
    let mut candidates: Vec<(Vec<u32>, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            let conf = path.join("Assets").join("KRApp.conf");
            if conf.is_file() {
                let name = entry.file_name().to_string_lossy().to_string();
                let ver: Vec<u32> = name.split('.').filter_map(|s| s.parse().ok()).collect();
                candidates.push((ver, conf));
            }
        }
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    candidates.into_iter().next().map(|(_, p)| p)
}

pub fn auto_detect_defaults(cfg: &mut AppConfig) {
    let drive_letters = ['E', 'D', 'F', 'C', 'G', 'H'];

    // 1. 探测国服基准目录
    if cfg.cn_path.is_empty() {
        for d in drive_letters {
            let candidates = [
                format!("{d}:\\guofu\\Wuthering Waves\\Wuthering Waves Game"),
                format!("{d}:\\Wuthering Waves\\Wuthering Waves Game"),
                format!("{d}:\\KuroGames\\Wuthering Waves\\Wuthering Waves Game"),
                format!("{d}:\\Games\\Wuthering Waves\\Wuthering Waves Game"),
            ];
            for c in candidates {
                let p = Path::new(&c);
                if p.join("Client").is_dir() || p.join("launcherDownloadConfig.json").is_file() {
                    cfg.cn_path = c;
                    break;
                }
            }
            if !cfg.cn_path.is_empty() {
                break;
            }
        }
    }

    // 2. 探测 Google Play 国际服目录
    if cfg.gp_path.is_empty() {
        for d in drive_letters {
            let candidates = [
                format!("{d}:\\google play\\Wuthering Waves"),
                format!("{d}:\\Google Play\\Wuthering Waves"),
                format!("{d}:\\GooglePlay\\Wuthering Waves"),
                format!("{d}:\\Wuthering Waves Global"),
            ];
            for c in candidates {
                let p = Path::new(&c);
                if p.is_dir() && (p.join("launcher.exe").is_file() || has_kr_app_conf(p)) {
                    cfg.gp_path = c;
                    break;
                }
            }
            if !cfg.gp_path.is_empty() {
                break;
            }
        }
    }

    // 3. 探测 WeGame 目录
    if cfg.wegame_path.is_empty() {
        for d in drive_letters {
            let c = format!("{d}:\\WeGameApps\\rail_apps\\Wuthering Waves(2002137)");
            if Path::new(&c).is_dir() {
                cfg.wegame_path = c;
                break;
            }
        }
    }

    // 4. 探测各官方启动器 exe
    if cfg.cn_launcher_exe.is_empty() {
        for d in drive_letters {
            for c in [
                format!("{d}:\\KuroGames Launcher\\launcher.exe"),
                format!("{d}:\\Wuthering Waves\\launcher.exe"),
            ] {
                if Path::new(&c).is_file() {
                    cfg.cn_launcher_exe = c;
                    break;
                }
            }
            if !cfg.cn_launcher_exe.is_empty() {
                break;
            }
        }
    }

    if cfg.gp_launcher_exe.is_empty() && !cfg.gp_path.is_empty() {
        let (l_dir, _) = resolve_gp_dirs(&cfg.gp_path);
        if let Some(ld) = l_dir {
            let exe = ld.join("launcher.exe");
            if exe.is_file() {
                cfg.gp_launcher_exe = exe.to_string_lossy().to_string();
            }
        }
    }

    if cfg.wegame_launcher_exe.is_empty() {
        for d in drive_letters {
            for c in [
                format!("{d}:\\WeGame\\wegame.exe"),
                format!("{d}:\\Program Files (x86)\\WeGame\\wegame.exe"),
                format!("{d}:\\Program Files\\WeGame\\wegame.exe"),
            ] {
                if Path::new(&c).is_file() {
                    cfg.wegame_launcher_exe = c;
                    break;
                }
            }
            if !cfg.wegame_launcher_exe.is_empty() {
                break;
            }
        }
    }

    auto_detect_pgr_defaults(cfg);
}

/// 解析战双帕弥什国服目录（接受外层目录或内层 `Punishing Gray Raven Game` 目录）
pub fn resolve_pgr_game_dir(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let p = PathBuf::from(trimmed);
    if p.join("PGR.exe").is_file() || p.join("PGR_Data").is_dir() {
        return Some(p);
    }
    let nested = p.join("Punishing Gray Raven Game");
    if nested.is_dir() {
        return Some(nested);
    }
    Some(p)
}

pub fn auto_detect_pgr_defaults(cfg: &mut AppConfig) {
    let drive_letters = ['E', 'D', 'F', 'C', 'G', 'H'];

    // 1. 优先从 %APPDATA%\KRInstall_haru\G148\C10001\kr_haru_game.json 读取库洛官方记录的安装目录
    if cfg.pgr_path.is_empty() {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let haru_json = PathBuf::from(appdata)
                .join("KRInstall_haru")
                .join("G148")
                .join("C10001")
                .join("kr_haru_game.json");
            if let Ok(text) = fs::read_to_string(haru_json) {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
                    if let Some(p_str) = v.get("path").and_then(|x| x.as_str()) {
                        let norm = p_str.replace('/', "\\");
                        if Path::new(&norm).is_dir() {
                            cfg.pgr_path = norm;
                        }
                    }
                }
            }
        }
    }

    // 2. 常见盘符兜底探测
    if cfg.pgr_path.is_empty() {
        for d in drive_letters {
            for c in [
                format!("{d}:\\Punishing Gray Raven\\Punishing Gray Raven Game"),
                format!("{d}:\\KuroGames\\Punishing Gray Raven\\Punishing Gray Raven Game"),
                format!("{d}:\\Games\\Punishing Gray Raven\\Punishing Gray Raven Game"),
            ] {
                let p = Path::new(&c);
                if p.join("PGR.exe").is_file() || p.join("PGR_Data").is_dir() {
                    cfg.pgr_path = c;
                    break;
                }
            }
            if !cfg.pgr_path.is_empty() {
                break;
            }
        }
    }

    // 3. 战双启动器：优先复用库洛游戏官方启动器，其次独立启动器或 PGR.exe
    if cfg.pgr_launcher_exe.is_empty() {
        if !cfg.cn_launcher_exe.is_empty() && Path::new(&cfg.cn_launcher_exe).is_file() {
            cfg.pgr_launcher_exe = cfg.cn_launcher_exe.clone();
        } else {
            for d in drive_letters {
                for c in [
                    format!("{d}:\\KuroGames Launcher\\launcher.exe"),
                    format!("{d}:\\Punishing Gray Raven\\launcher.exe"),
                ] {
                    if Path::new(&c).is_file() {
                        cfg.pgr_launcher_exe = c;
                        break;
                    }
                }
                if !cfg.pgr_launcher_exe.is_empty() {
                    break;
                }
            }
        }
    }
}
