use base64::Engine;
use serde::{Deserialize, Serialize};
use std::ffi::OsStr;
use std::fs::{self, File};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::AsRawHandle;
use std::path::{Path, PathBuf};
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{
    CloseHandle, GetLastError, LocalFree, ERROR_ALREADY_EXISTS, ERROR_FILE_NOT_FOUND, HANDLE,
    HLOCAL, HWND,
};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWCP_ROUND, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR,
    DWMWA_TEXT_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
    DWM_WINDOW_CORNER_PREFERENCE,
};
use windows::Win32::Security::Cryptography::{
    BCryptGenRandom, CryptProtectData, CryptUnprotectData, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
    CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};
use windows::Win32::Storage::FileSystem::{
    CreateHardLinkW, GetDiskFreeSpaceExW, GetFileInformationByHandle, GetVolumeInformationW,
    GetVolumePathNameW, BY_HANDLE_FILE_INFORMATION,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows::Win32::System::Threading::{
    CreateEventW, CreateMutexW, OpenProcess, QueryFullProcessImageNameW, SetEvent,
    WaitForSingleObject, INFINITE, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VolumeInfo {
    pub volume_root: String,
    pub fs_type: String,
    pub total_bytes: u64,
    pub free_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileIdentity {
    pub volume_serial: u32,
    pub file_index: u64,
    pub link_count: u32,
    pub file_size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunningProcessInfo {
    pub pid: u32,
    pub name: String,
    /// "blocking" = 正在运行游戏本体或库洛启动器，必须先关闭；"advisory" = WeGame 托盘客户端，提示勿点击修复/更新
    pub severity: String,
    pub label: String,
}

fn to_wide_null(s: &OsStr) -> Vec<u16> {
    s.encode_wide().chain(std::iter::once(0)).collect()
}

fn nearest_existing_ancestor(path: &Path) -> Option<PathBuf> {
    let mut cur = path.to_path_buf();
    loop {
        if cur.exists() {
            return Some(cur);
        }
        if !cur.pop() {
            return None;
        }
    }
}

pub fn get_volume_info(path: &Path) -> Result<VolumeInfo, String> {
    let probe = nearest_existing_ancestor(path)
        .ok_or_else(|| format!("路径无效或驱动器不存在: {}", path.display()))?;

    let probe_w = to_wide_null(probe.as_os_str());
    let mut vol_buf = vec![0u16; 260];

    unsafe {
        GetVolumePathNameW(PCWSTR(probe_w.as_ptr()), &mut vol_buf)
            .map_err(|e| format!("获取卷路径失败 ({}): {e}", probe.display()))?;
    }

    let end = vol_buf.iter().position(|&c| c == 0).unwrap_or(vol_buf.len());
    let volume_root = String::from_utf16_lossy(&vol_buf[..end]);

    let root_w = to_wide_null(OsStr::new(&volume_root));
    let mut fs_buf = vec![0u16; 64];
    let mut free_avail: u64 = 0;
    let mut total_bytes: u64 = 0;
    let mut total_free: u64 = 0;

    unsafe {
        GetVolumeInformationW(
            PCWSTR(root_w.as_ptr()),
            None,
            None,
            None,
            None,
            Some(&mut fs_buf),
        )
        .map_err(|e| format!("获取文件系统信息失败 ({volume_root}): {e}"))?;

        GetDiskFreeSpaceExW(
            PCWSTR(root_w.as_ptr()),
            Some(&mut free_avail),
            Some(&mut total_bytes),
            Some(&mut total_free),
        )
        .map_err(|e| format!("获取磁盘剩余空间失败 ({volume_root}): {e}"))?;
    }

    let fs_end = fs_buf.iter().position(|&c| c == 0).unwrap_or(fs_buf.len());
    let fs_type = String::from_utf16_lossy(&fs_buf[..fs_end]);

    Ok(VolumeInfo {
        volume_root,
        fs_type,
        total_bytes,
        free_bytes: free_avail,
    })
}

pub fn same_volume(a: &Path, b: &Path) -> Result<bool, String> {
    let va = get_volume_info(a)?;
    let vb = get_volume_info(b)?;
    Ok(va.volume_root.eq_ignore_ascii_case(&vb.volume_root))
}

pub fn get_file_identity(path: &Path) -> Option<FileIdentity> {
    let file = File::open(path).ok()?;
    let handle = HANDLE(file.as_raw_handle());
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    unsafe {
        GetFileInformationByHandle(handle, &mut info).ok()?;
    }
    let file_index = ((info.nFileIndexHigh as u64) << 32) | (info.nFileIndexLow as u64);
    let file_size = ((info.nFileSizeHigh as u64) << 32) | (info.nFileSizeLow as u64);
    Some(FileIdentity {
        volume_serial: info.dwVolumeSerialNumber,
        file_index,
        link_count: info.nNumberOfLinks,
        file_size,
    })
}

pub fn is_same_hardlink(a: &Path, b: &Path) -> bool {
    match (get_file_identity(a), get_file_identity(b)) {
        (Some(ia), Some(ib)) => {
            ia.volume_serial == ib.volume_serial && ia.file_index == ib.file_index
        }
        _ => false,
    }
}

/// 创建（或原子替换）指向 `src` 的 NTFS 硬链接到 `dst`。
/// - 若 `dst` 已经硬链接到 `src`，直接跳过返回 `Ok(false)`。
/// - 否则在同目录创建临时硬链接后原子替换 `dst`，返回 `Ok(true)`。
/// - 标准 NTFS 硬链接不需要管理员权限。
pub fn create_hardlink_replace(src: &Path, dst: &Path) -> Result<bool, String> {
    if !src.is_file() {
        return Err(format!("源文件不存在: {}", src.display()));
    }
    if dst.is_file() && is_same_hardlink(src, dst) {
        return Ok(false);
    }

    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("创建目标目录失败 ({}): {e}", parent.display()))?;
    }

    let tmp_name = format!(
        ".{}.wwlink.{}.tmp",
        dst.file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "file".to_string()),
        std::process::id()
    );
    let tmp = dst.with_file_name(tmp_name);
    if tmp.exists() {
        let _ = fs::remove_file(&tmp);
    }

    let dst_w = to_wide_null(tmp.as_os_str());
    let src_w = to_wide_null(src.as_os_str());

    unsafe {
        CreateHardLinkW(PCWSTR(dst_w.as_ptr()), PCWSTR(src_w.as_ptr()), None).map_err(|e| {
            format!(
                "创建 NTFS 硬链接失败 ({} -> {}): {e}（请确保两端位于同一 NTFS 分区且未被占用）",
                src.display(),
                dst.display()
            )
        })?;
    }

    if let Err(e) = fs::rename(&tmp, dst) {
        // Windows 上如果目标已存在只读属性，尝试去除只读后重试
        if dst.exists() {
            if let Ok(meta) = fs::metadata(dst) {
                let mut perms = meta.permissions();
                if perms.readonly() {
                    perms.set_readonly(false);
                    let _ = fs::set_permissions(dst, perms);
                }
            }
            let _ = fs::remove_file(dst);
            if let Err(e2) = fs::rename(&tmp, dst) {
                let _ = fs::remove_file(&tmp);
                return Err(format!("原子替换目标文件失败 ({}): {e2}", dst.display()));
            }
        } else {
            let _ = fs::remove_file(&tmp);
            return Err(format!("原子替换目标文件失败 ({}): {e}", dst.display()));
        }
    }

    Ok(true)
}

fn query_process_path(pid: u32) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; 1024];
        let mut len = buf.len() as u32;
        let res = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        );
        let _ = CloseHandle(handle);
        if res.is_ok() && len > 0 {
            Some(String::from_utf16_lossy(&buf[..len as usize]))
        } else {
            None
        }
    }
}

/// 扫描正在运行的鸣潮游戏本体与各渠道启动器进程（按完整路径过滤无关 launcher.exe）
pub fn scan_running_game_processes() -> Vec<RunningProcessInfo> {
    let mut found = Vec::new();
    let mut kuro_launcher_pids = Vec::new();
    let mut elevated_launcher_count = 0usize;
    let mut wegame_seen = false;

    let snap = match unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) } {
        Ok(h) => h,
        Err(_) => return found,
    };

    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };

    unsafe {
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                let end = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..end]);
                let lower = name.to_lowercase();

                if lower == "client-win64-shipping.exe" || lower == "wuthering waves.exe" {
                    found.push(RunningProcessInfo {
                        pid: entry.th32ProcessID,
                        name,
                        severity: "blocking".to_string(),
                        label: "鸣潮游戏本体运行中（请先退出游戏）".to_string(),
                    });
                } else if lower == "launcher.exe" || lower == "krlauncher.exe" {
                    match query_process_path(entry.th32ProcessID) {
                        Some(full_path) => {
                            let pl = full_path.to_lowercase();
                            if pl.contains("wuthering")
                                || pl.contains("kuro")
                                || pl.contains("google play")
                                || pl.contains("guofu")
                            {
                                kuro_launcher_pids.push((entry.th32ProcessID, name));
                            }
                        }
                        None => {
                            elevated_launcher_count += 1;
                        }
                    }
                } else if lower == "wegame.exe" && !wegame_seen {
                    wegame_seen = true;
                    found.push(RunningProcessInfo {
                        pid: entry.th32ProcessID,
                        name,
                        severity: "advisory".to_string(),
                        label: "WeGame 客户端在后台运行（切到国际服态时切勿在 WeGame 点修复/更新）".to_string(),
                    });
                }

                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }

    if let Some((pid, name)) = kuro_launcher_pids.first() {
        let extra = if kuro_launcher_pids.len() > 1 {
            format!(" (共 {} 个子进程)", kuro_launcher_pids.len())
        } else {
            String::new()
        };
        found.push(RunningProcessInfo {
            pid: *pid,
            name: name.clone(),
            severity: "blocking".to_string(),
            label: format!("库洛 / Google Play 鸣潮启动器运行中{extra}（请先关闭再同步或切态）"),
        });
    } else if elevated_launcher_count > 0 {
        found.push(RunningProcessInfo {
            pid: 0,
            name: format!("launcher.exe (×{elevated_launcher_count})"),
            severity: "advisory".to_string(),
            label: "检测到提权运行中的 launcher.exe；若它是鸣潮启动器请先关闭，防止校验或占用冲突".to_string(),
        });
    }

    found
}

/// 唤起外部官方启动器或 URI，不做任何进程注入
pub fn launch_external(target: &str, working_dir: Option<&Path>) -> Result<(), String> {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Err("启动器路径为空，请先在路径配置中选择对应的官方启动器".to_string());
    }
    let is_uri = trimmed.contains("://");
    if !is_uri && !Path::new(trimmed).exists() {
        return Err(format!("启动器文件不存在: {trimmed}"));
    }

    let op = to_wide_null(OsStr::new("open"));
    let file = to_wide_null(OsStr::new(trimmed));
    let dir_w = working_dir.map(|d| to_wide_null(d.as_os_str()));
    let dir_ptr = match &dir_w {
        Some(v) => PCWSTR(v.as_ptr()),
        None => PCWSTR::null(),
    };

    let res = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(op.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            dir_ptr,
            SW_SHOWNORMAL,
        )
    };

    if (res.0 as isize) <= 32 {
        return Err(format!("唤起官方启动器失败（错误码 {}）: {trimmed}", res.0 as isize));
    }
    Ok(())
}

/// 静默打开资源管理器定位目录
pub fn open_folder_in_explorer(dir: &Path) -> Result<(), String> {
    let target = nearest_existing_ancestor(dir)
        .ok_or_else(|| format!("目录不存在: {}", dir.display()))?;
    let op = to_wide_null(OsStr::new("open"));
    let file = to_wide_null(target.as_os_str());
    let res = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(op.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (res.0 as isize) <= 32 {
        return Err(format!("打开目录失败: {}", target.display()));
    }
    Ok(())
}

/// 为无边框融合标题栏应用 Windows 11 原生圆角、冰蓝细边框与浅色窗体属性
pub fn apply_white_titlebar(hwnd_raw: isize) {
    let hwnd = HWND(hwnd_raw as *mut std::ffi::c_void);
    let dark_mode: i32 = 0; // FALSE -> 浅色窗口模式
    let caption_color: u32 = 0x00FE_F8F3; // COLORREF BGR: #F3F8FE 冰雾浅蓝白
    let text_color: u32 = 0x0038_1F0F; // COLORREF BGR: #0F1F38 深海墨字
    let border_color: u32 = 0x00F4_E6D8; // COLORREF BGR: #D8E6F4 冰蓝细边
    let corner_pref: DWM_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND;
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark_mode as *const _ as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner_pref as *const _ as *const _,
            std::mem::size_of::<DWM_WINDOW_CORNER_PREFERENCE>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_CAPTION_COLOR,
            &caption_color as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_TEXT_COLOR,
            &text_color as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &border_color as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

/// 设置或取消当前用户的 Windows 开机自启（HKCU\...\Run，无需管理员权限）
pub fn set_autostart_enabled(enabled: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("获取程序路径失败: {e}"))?;
    let exe_str = exe.to_string_lossy().to_string();
    // 避免开发/测试二进制写入用户真实开机自启项
    let lower = exe_str.to_lowercase();
    if lower.contains("\\target\\debug\\") || lower.contains("\\deps\\") {
        return Ok(());
    }

    let subkey_w = to_wide_null(OsStr::new(
        "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    ));
    let name_w = to_wide_null(OsStr::new("KuroHub"));

    unsafe {
        let mut hkey = HKEY::default();
        let status = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            Some(0),
            KEY_SET_VALUE | KEY_QUERY_VALUE,
            &mut hkey,
        );
        if status.is_err() {
            return Err(format!("打开开机启动注册表项失败: {status:?}"));
        }

        let res = if enabled {
            let cmd = format!("\"{exe_str}\" --autostart");
            let val_w = to_wide_null(OsStr::new(&cmd));
            let bytes = std::slice::from_raw_parts(
                val_w.as_ptr() as *const u8,
                val_w.len() * std::mem::size_of::<u16>(),
            );
            let s = RegSetValueExW(hkey, PCWSTR(name_w.as_ptr()), Some(0), REG_SZ, Some(bytes));
            if s.is_err() {
                Err(format!("写入开机自启项失败: {s:?}"))
            } else {
                Ok(())
            }
        } else {
            let s = RegDeleteValueW(hkey, PCWSTR(name_w.as_ptr()));
            if s.is_err() && s != ERROR_FILE_NOT_FOUND {
                Err(format!("移除开机自启项失败: {s:?}"))
            } else {
                Ok(())
            }
        };

        let _ = RegCloseKey(hkey);
        res
    }
}

/// 查询注册表中是否已存在 KuroHub 开机自启项
#[allow(dead_code)]
pub fn is_autostart_registered() -> bool {
    let subkey_w = to_wide_null(OsStr::new(
        "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    ));
    let name_w = to_wide_null(OsStr::new("KuroHub"));
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            Some(0),
            KEY_QUERY_VALUE,
            &mut hkey,
        )
        .is_err()
        {
            return false;
        }
        let mut size: u32 = 0;
        let exists = RegQueryValueExW(
            hkey,
            PCWSTR(name_w.as_ptr()),
            None,
            None,
            None,
            Some(&mut size),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        exists
    }
}

/// 单实例守卫：防止开机自启在托盘后，用户再次双击启动出两个重复托盘图标
pub struct SingleInstanceGuard {
    _mutex: isize,
    wake_event: isize,
}

impl SingleInstanceGuard {
    /// 获取单实例锁；如果已有实例在运行，唤醒已有实例主窗口并返回 None
    pub fn acquire_or_wake() -> Option<Self> {
        let mutex_name = to_wide_null(OsStr::new("Local\\KuroHub_SingleInstance_Mutex"));
        let event_name = to_wide_null(OsStr::new("Local\\KuroHub_ShowWindow_Event"));
        unsafe {
            let Ok(h_mutex) = CreateMutexW(None, false, PCWSTR(mutex_name.as_ptr())) else {
                return Some(Self {
                    _mutex: 0,
                    wake_event: 0,
                });
            };
            let already = GetLastError() == ERROR_ALREADY_EXISTS;
            if already {
                if let Ok(h_ev) = CreateEventW(None, false, false, PCWSTR(event_name.as_ptr())) {
                    let _ = SetEvent(h_ev);
                    let _ = CloseHandle(h_ev);
                }
                let _ = CloseHandle(h_mutex);
                return None;
            }
            let wake_ev = CreateEventW(None, false, false, PCWSTR(event_name.as_ptr()))
                .map(|h| h.0 as isize)
                .unwrap_or(0);
            Some(Self {
                _mutex: h_mutex.0 as isize,
                wake_event: wake_ev,
            })
        }
    }

    /// 启动内核级零 CPU 唤醒监听线程（收到第二次双击信号时唤起主窗口）
    pub fn spawn_wake_listener<F: Fn() + Send + 'static>(&self, on_wake: F) {
        let raw_ev = self.wake_event;
        if raw_ev == 0 {
            return;
        }
        std::thread::spawn(move || {
            let handle = HANDLE(raw_ev as *mut std::ffi::c_void);
            loop {
                let wait_res = unsafe { WaitForSingleObject(handle, INFINITE) };
                if wait_res.0 == 0 {
                    on_wake();
                } else {
                    break;
                }
            }
        });
    }
}

/// 使用 Windows DPAPI 对敏感凭据（如库街区 Token）做当前用户级加密存储
pub fn dpapi_encrypt_string(plain: &str) -> String {
    if plain.is_empty() {
        return String::new();
    }
    let bytes = plain.as_bytes();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if CryptProtectData(
            &in_blob,
            PCWSTR::null(),
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
        .is_ok()
            && !out_blob.pbData.is_null()
            && out_blob.cbData > 0
        {
            let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
            let encoded = base64::engine::general_purpose::STANDARD.encode(slice);
            let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut std::ffi::c_void)));
            return format!("dpapi:{encoded}");
        }
    }
    format!(
        "b64:{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    )
}

/// 解密由 dpapi_encrypt_string 加密的敏感凭据
pub fn dpapi_decrypt_string(stored: &str) -> Option<String> {
    if stored.is_empty() {
        return None;
    }
    if let Some(rest) = stored.strip_prefix("dpapi:") {
        let mut raw = base64::engine::general_purpose::STANDARD.decode(rest).ok()?;
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: raw.len() as u32,
            pbData: raw.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB::default();
        unsafe {
            if CryptUnprotectData(
                &in_blob,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
            .is_ok()
                && !out_blob.pbData.is_null()
                && out_blob.cbData > 0
            {
                let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
                let text = String::from_utf8(slice.to_vec()).ok();
                let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut std::ffi::c_void)));
                return text;
            }
        }
        return None;
    }
    if let Some(rest) = stored.strip_prefix("b64:") {
        let raw = base64::engine::general_purpose::STANDARD.decode(rest).ok()?;
        return String::from_utf8(raw).ok();
    }
    Some(stored.to_string())
}

/// 使用 Windows 系统加密级随机数生成器（BCryptGenRandom）填充随机字节
pub fn fill_os_random(buf: &mut [u8]) {
    unsafe {
        if BCryptGenRandom(None, buf, BCRYPT_USE_SYSTEM_PREFERRED_RNG).is_ok() {
            return;
        }
    }
    // 极端兜底
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    for (i, b) in buf.iter_mut().enumerate() {
        *b = ((nanos >> ((i % 16) * 8)) as u8).wrapping_add(i as u8);
    }
}

/// 获取或首次自动生成本机当前用户专属的 256-bit 随机数据库主密钥，
/// 使用 Windows DPAPI 加密后存放在 HKCU\Software\KuroHub\DbMasterKey（与 kurohub.db 隔离，无需管理员权限）
pub fn get_or_create_db_master_key() -> [u8; 32] {
    static CACHED: std::sync::OnceLock<[u8; 32]> = std::sync::OnceLock::new();
    *CACHED.get_or_init(|| {
        let subkey_w = to_wide_null(OsStr::new("Software\\KuroHub"));
        let val_name_w = to_wide_null(OsStr::new("DbMasterKey"));

        // 1. 尝试从当前用户注册表读取并用 Windows DPAPI 解密
        unsafe {
            let mut hkey = HKEY::default();
            if RegOpenKeyExW(
                HKEY_CURRENT_USER,
                PCWSTR(subkey_w.as_ptr()),
                Some(0),
                KEY_QUERY_VALUE,
                &mut hkey,
            )
            .is_ok()
            {
                let mut byte_len: u32 = 0;
                if RegQueryValueExW(
                    hkey,
                    PCWSTR(val_name_w.as_ptr()),
                    None,
                    None,
                    None,
                    Some(&mut byte_len),
                )
                .is_ok()
                    && byte_len > 2
                    && byte_len < 65536
                {
                    let mut raw_u16 = vec![0u16; (byte_len as usize + 1) / 2];
                    let mut actual_len = byte_len;
                    if RegQueryValueExW(
                        hkey,
                        PCWSTR(val_name_w.as_ptr()),
                        None,
                        None,
                        Some(raw_u16.as_mut_ptr() as *mut u8),
                        Some(&mut actual_len),
                    )
                    .is_ok()
                    {
                        let end = raw_u16
                            .iter()
                            .position(|&c| c == 0)
                            .unwrap_or(raw_u16.len());
                        let stored = String::from_utf16_lossy(&raw_u16[..end]);
                        if let Some(hex_key) = dpapi_decrypt_string(&stored) {
                            if let Ok(bytes) =
                                base64::engine::general_purpose::STANDARD.decode(hex_key.trim())
                            {
                                if bytes.len() == 32 {
                                    let mut key = [0u8; 32];
                                    key.copy_from_slice(&bytes);
                                    let _ = RegCloseKey(hkey);
                                    return key;
                                }
                            }
                        }
                    }
                }
                let _ = RegCloseKey(hkey);
            }
        }

        // 2. 首次启动：使用 OS CSPRNG 自动生成 256-bit 随机主密钥并通过 DPAPI 加密写入 HKCU
        let mut key = [0u8; 32];
        fill_os_random(&mut key);
        let key_b64 = base64::engine::general_purpose::STANDARD.encode(key);
        let wrapped = dpapi_encrypt_string(&key_b64);

        unsafe {
            let mut hkey = HKEY::default();
            if RegCreateKeyExW(
                HKEY_CURRENT_USER,
                PCWSTR(subkey_w.as_ptr()),
                Some(0),
                PCWSTR::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_SET_VALUE,
                None,
                &mut hkey,
                None,
            )
            .is_ok()
            {
                let wrapped_w = to_wide_null(OsStr::new(&wrapped));
                let bytes = std::slice::from_raw_parts(
                    wrapped_w.as_ptr() as *const u8,
                    wrapped_w.len() * std::mem::size_of::<u16>(),
                );
                let _ = RegSetValueExW(
                    hkey,
                    PCWSTR(val_name_w.as_ptr()),
                    Some(0),
                    REG_SZ,
                    Some(bytes),
                );
                let _ = RegCloseKey(hkey);
            }
        }
        key
    })
}

// 消除未使用警告（保留 PWSTR import 方便后续扩展）
#[allow(dead_code)]
fn _unused(_: PWSTR) {}
