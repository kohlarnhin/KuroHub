//! 鸣潮国际服单独禁用 IPv6（Windows Filtering Platform / WFP 内核级过滤）
//!
//! 设计要点：
//! - 仅在 `FWPM_LAYER_ALE_AUTH_CONNECT_V6` 层拦截目标国际服 `Client-Win64-Shipping.exe`
//!   发往公网单播 IPv6（`2000::/3`）的出站 TCP/UDP 流量；
//! - 不影响 `::1` 本地回环与 `fe80::/10` 链路本地通信，不影响鸣潮国服、WeGame 及其他任何软件的 IPv6；
//! - 直接由 Windows 基础筛选引擎（BFE）内核执行，即使 Windows Defender 防火墙处于关闭状态也照常生效；
//! - 使用 `FWPM_FILTER_FLAG_PERSISTENT` 持久化，重启系统后自动保持，零后台进程、零游戏注入；
//! - KuroHub 平时无需管理员权限启动；仅在用户切换该开关时，按需通过 UAC 拉起自身轻量 CLI 子进程
//!   （`--wfp-gp-ipv6 ...`）完成内核 WFP 事务后立即退出。

use crate::config::{resolve_gp_dirs, AppConfig};
use crate::win_fs::scan_running_game_processes;
use serde::{Deserialize, Serialize};
use std::ffi::OsStr;
use std::fs;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use windows::core::{GUID, PCWSTR, PWSTR};
use windows::Win32::Foundation::{
    CloseHandle, GetLastError, ERROR_CANCELLED, FWP_E_ALREADY_EXISTS, FWP_E_FILTER_NOT_FOUND,
    FWP_E_IN_USE, FWP_E_PROVIDER_NOT_FOUND, FWP_E_SUBLAYER_NOT_FOUND, HANDLE,
};
use windows::Win32::NetworkManagement::WindowsFilteringPlatform::{
    FwpmEngineClose0, FwpmEngineOpen0, FwpmFilterAdd0, FwpmFilterDeleteByKey0,
    FwpmFilterGetByKey0, FwpmFreeMemory0, FwpmGetAppIdFromFileName0, FwpmProviderAdd0,
    FwpmProviderDeleteByKey0, FwpmSubLayerAdd0, FwpmSubLayerDeleteByKey0, FwpmTransactionAbort0,
    FwpmTransactionBegin0, FwpmTransactionCommit0, FWPM_ACTION0, FWPM_CONDITION_ALE_APP_ID,
    FWPM_CONDITION_IP_REMOTE_ADDRESS, FWPM_DISPLAY_DATA0, FWPM_FILTER0, FWPM_FILTER_CONDITION0,
    FWPM_FILTER_FLAG_PERSISTENT, FWPM_LAYER_ALE_AUTH_CONNECT_V6, FWPM_PROVIDER0,
    FWPM_PROVIDER_FLAG_PERSISTENT, FWPM_SUBLAYER0, FWPM_SUBLAYER_FLAG_PERSISTENT, FWP_ACTION_BLOCK,
    FWP_BYTE_BLOB, FWP_BYTE_BLOB_TYPE, FWP_CONDITION_VALUE0, FWP_CONDITION_VALUE0_0, FWP_EMPTY,
    FWP_MATCH_EQUAL, FWP_V6_ADDR_AND_MASK, FWP_V6_ADDR_MASK, FWP_VALUE0,
};
use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
use windows::Win32::System::Rpc::RPC_C_AUTHN_WINNT;
use windows::Win32::System::Threading::{
    GetCurrentProcess, GetExitCodeProcess, OpenProcessToken, WaitForSingleObject,
};
use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;

/// 固定 GUID，保证重复应用完全幂等、关闭时可精准清理零残留
const KUROHUB_WFP_PROVIDER_KEY: GUID = GUID::from_u128(0x7c8f_2a14_4e93_4d61_9b5a_2e81_c40f_1901);
const KUROHUB_WFP_SUBLAYER_KEY: GUID = GUID::from_u128(0x7c8f_2a14_4e93_4d61_9b5a_2e81_c40f_1902);
const KUROHUB_WFP_GP_IPV6_FILTER_KEY: GUID =
    GUID::from_u128(0x7c8f_2a14_4e93_4d61_9b5a_2e81_c40f_1903);

const CLI_FLAG: &str = "--wfp-gp-ipv6";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpIpv6Status {
    /// 当前拦截规则是否已启用
    pub enabled: bool,
    /// 是否直接从 Windows 内核 BFE 实查验证（false 表示无权读取时回退至本地记录）
    pub verified_by_kernel: bool,
    /// 根据当前国际服目录解析出的 Client-Win64-Shipping.exe 路径
    pub exe_path: Option<String>,
    /// 该 exe 文件当前是否存在于磁盘
    pub exe_exists: bool,
    /// 已生效规则对应的 exe 路径（配置记录或内核反查）
    pub applied_exe_path: Option<String>,
    /// 规则已开启，但当前国际服目录与规则绑定的 exe 路径不一致，需要重新应用
    pub path_mismatch: bool,
    /// 当前是否检测到鸣潮游戏本体正在运行（提示用户重登生效）
    pub game_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpIpv6ToggleResult {
    pub status: GpIpv6Status,
    pub config: AppConfig,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct HelperOutput {
    ok: bool,
    message: String,
    #[serde(default)]
    active: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum CliAction {
    Enable { exe: PathBuf, out: PathBuf },
    Disable { out: PathBuf },
    Status { exe: Option<PathBuf>, out: Option<PathBuf> },
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum KernelWfpProbe {
    Active {
        matches_expected_exe: Option<bool>,
        nt_app_id: Option<String>,
    },
    Inactive,
    Unreadable(u32),
}

fn to_wide_null(s: &OsStr) -> Vec<u16> {
    s.encode_wide().chain(std::iter::once(0)).collect()
}

fn str_to_wide_null(s: &str) -> Vec<u16> {
    to_wide_null(OsStr::new(s))
}

/// 构造覆盖全部公网单播 IPv6 的前缀 `2000::/3`（保留 `::1` 与 `fe80::/10` 不受影响）
fn global_unicast_v6_mask() -> FWP_V6_ADDR_AND_MASK {
    let mut addr = [0u8; 16];
    addr[0] = 0x20;
    FWP_V6_ADDR_AND_MASK {
        addr,
        prefixLength: 3,
    }
}

/// 解析国际服实际游戏主程序 `Client\Binaries\Win64\Client-Win64-Shipping.exe`
pub fn resolve_gp_client_exe(gp_path_raw: &str) -> Option<PathBuf> {
    let (_, gp_game_dir) = resolve_gp_dirs(gp_path_raw);
    let game_dir = gp_game_dir?;
    Some(
        game_dir
            .join("Client")
            .join("Binaries")
            .join("Win64")
            .join("Client-Win64-Shipping.exe"),
    )
}

fn normalize_path_cmp(s: &str) -> String {
    s.trim().replace('/', "\\").to_ascii_lowercase()
}

fn decode_utf16le_blob(bytes: &[u8]) -> String {
    let u16s: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();
    let end = u16s.iter().position(|&c| c == 0).unwrap_or(u16s.len());
    String::from_utf16_lossy(&u16s[..end])
}

fn compare_app_id_bytes(a: &[u8], b: &[u8]) -> bool {
    let sa = decode_utf16le_blob(a);
    let sb = decode_utf16le_blob(b);
    !sa.is_empty() && sa.eq_ignore_ascii_case(&sb)
}

/// 判断当前进程是否已具备管理员提权令牌
pub fn is_process_elevated() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elev = TOKEN_ELEVATION::default();
        let mut ret_len: u32 = 0;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elev as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret_len,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elev.TokenIsElevated != 0
    }
}

struct EngineGuard(HANDLE);
impl Drop for EngineGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = FwpmEngineClose0(self.0);
            }
        }
    }
}

struct AppIdGuard(*mut FWP_BYTE_BLOB);
impl Drop for AppIdGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                let mut p = self.0 as *mut core::ffi::c_void;
                FwpmFreeMemory0(&mut p);
            }
        }
    }
}

struct FilterPtrGuard(*mut FWPM_FILTER0);
impl Drop for FilterPtrGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                let mut p = self.0 as *mut core::ffi::c_void;
                FwpmFreeMemory0(&mut p);
            }
        }
    }
}

fn open_wfp_engine() -> Result<EngineGuard, u32> {
    let mut handle = HANDLE::default();
    let rc = unsafe {
        FwpmEngineOpen0(
            PCWSTR::null(),
            RPC_C_AUTHN_WINNT,
            None,
            None,
            &mut handle,
        )
    };
    if rc == 0 {
        Ok(EngineGuard(handle))
    } else {
        Err(rc)
    }
}

fn get_app_id_for_exe(exe_path: &Path) -> Result<AppIdGuard, u32> {
    let w = to_wide_null(exe_path.as_os_str());
    let mut app_id: *mut FWP_BYTE_BLOB = std::ptr::null_mut();
    let rc = unsafe { FwpmGetAppIdFromFileName0(PCWSTR(w.as_ptr()), &mut app_id) };
    if rc == 0 && !app_id.is_null() {
        Ok(AppIdGuard(app_id))
    } else {
        Err(if rc == 0 { 1 } else { rc })
    }
}

fn query_wfp_kernel_state(expected_exe: Option<&Path>) -> KernelWfpProbe {
    let engine = match open_wfp_engine() {
        Ok(e) => e,
        Err(rc) => return KernelWfpProbe::Unreadable(rc),
    };

    let mut filter_ptr: *mut FWPM_FILTER0 = std::ptr::null_mut();
    let rc = unsafe {
        FwpmFilterGetByKey0(
            engine.0,
            &KUROHUB_WFP_GP_IPV6_FILTER_KEY,
            &mut filter_ptr,
        )
    };

    if rc == FWP_E_FILTER_NOT_FOUND.0 as u32 {
        return KernelWfpProbe::Inactive;
    }
    if rc != 0 || filter_ptr.is_null() {
        return KernelWfpProbe::Unreadable(rc);
    }

    let _guard = FilterPtrGuard(filter_ptr);
    let mut found_blob: Option<&[u8]> = None;
    unsafe {
        let filter = &*filter_ptr;
        if !filter.filterCondition.is_null() && filter.numFilterConditions > 0 {
            let conds = std::slice::from_raw_parts(
                filter.filterCondition,
                filter.numFilterConditions as usize,
            );
            for cond in conds {
                if cond.fieldKey == FWPM_CONDITION_ALE_APP_ID
                    && cond.conditionValue.r#type == FWP_BYTE_BLOB_TYPE
                {
                    let blob_ptr = cond.conditionValue.Anonymous.byteBlob;
                    if !blob_ptr.is_null() {
                        let blob = &*blob_ptr;
                        if !blob.data.is_null() && blob.size > 0 {
                            found_blob =
                                Some(std::slice::from_raw_parts(blob.data, blob.size as usize));
                            break;
                        }
                    }
                }
            }
        }
    }

    let nt_app_id = found_blob.map(decode_utf16le_blob);
    let matches_expected_exe = match (found_blob, expected_exe) {
        (Some(actual_bytes), Some(exe)) if exe.is_file() => {
            if let Ok(expected_guard) = get_app_id_for_exe(exe) {
                unsafe {
                    let exp = &*expected_guard.0;
                    if !exp.data.is_null() && exp.size > 0 {
                        let exp_bytes = std::slice::from_raw_parts(exp.data, exp.size as usize);
                        Some(compare_app_id_bytes(actual_bytes, exp_bytes))
                    } else {
                        None
                    }
                }
            } else {
                None
            }
        }
        _ => None,
    };

    KernelWfpProbe::Active {
        matches_expected_exe,
        nt_app_id,
    }
}

/// 在已提权上下文中直接执行 WFP 内核规则写入或清除
fn apply_wfp_direct(enable: bool, exe_path: Option<&Path>) -> Result<String, String> {
    if enable {
        let exe = exe_path
            .ok_or_else(|| "尚未配置国际服目录，无法定位 Client-Win64-Shipping.exe".to_string())?;
        if !exe.is_file() {
            return Err(format!(
                "未找到国际服主程序：{}（请先确认国际服游戏目录是否正确）",
                exe.display()
            ));
        }

        let app_id_guard = get_app_id_for_exe(exe)
            .map_err(|rc| format!("解析国际服程序 WFP AppId 失败（错误码 0x{rc:08X}）"))?;

        let engine = open_wfp_engine()
            .map_err(|rc| format!("打开 Windows 基础筛选引擎（BFE）失败（错误码 0x{rc:08X}）"))?;

        let rc = unsafe { FwpmTransactionBegin0(engine.0, 0) };
        if rc != 0 {
            return Err(format!("开启 WFP 事务失败（错误码 0x{rc:08X}）"));
        }

        let txn_res = (|| -> Result<(), String> {
            let mut prov_name = str_to_wide_null("KuroHub");
            let mut prov_desc =
                str_to_wide_null("KuroHub Wuthering Waves Global IPv6 isolation provider");
            let provider = FWPM_PROVIDER0 {
                providerKey: KUROHUB_WFP_PROVIDER_KEY,
                displayData: FWPM_DISPLAY_DATA0 {
                    name: PWSTR(prov_name.as_mut_ptr()),
                    description: PWSTR(prov_desc.as_mut_ptr()),
                },
                flags: FWPM_PROVIDER_FLAG_PERSISTENT,
                ..Default::default()
            };
            let rc_p = unsafe { FwpmProviderAdd0(engine.0, &provider, None) };
            if rc_p != 0 && rc_p != FWP_E_ALREADY_EXISTS.0 as u32 {
                return Err(format!("注册 WFP Provider 失败（错误码 0x{rc_p:08X}）"));
            }

            let mut sub_name = str_to_wide_null("KuroHub Global IPv6 Blocker");
            let mut sub_desc =
                str_to_wide_null("Blocks outbound public IPv6 for Wuthering Waves Global client only");
            let mut prov_key_copy = KUROHUB_WFP_PROVIDER_KEY;
            let sublayer = FWPM_SUBLAYER0 {
                subLayerKey: KUROHUB_WFP_SUBLAYER_KEY,
                displayData: FWPM_DISPLAY_DATA0 {
                    name: PWSTR(sub_name.as_mut_ptr()),
                    description: PWSTR(sub_desc.as_mut_ptr()),
                },
                flags: FWPM_SUBLAYER_FLAG_PERSISTENT,
                providerKey: &mut prov_key_copy,
                weight: 0xFFFF,
                ..Default::default()
            };
            let rc_s = unsafe { FwpmSubLayerAdd0(engine.0, &sublayer, None) };
            if rc_s != 0 && rc_s != FWP_E_ALREADY_EXISTS.0 as u32 {
                return Err(format!("注册 WFP SubLayer 失败（错误码 0x{rc_s:08X}）"));
            }

            // 先删除旧规则保证路径变更时原子替换、不留残留
            let rc_del =
                unsafe { FwpmFilterDeleteByKey0(engine.0, &KUROHUB_WFP_GP_IPV6_FILTER_KEY) };
            if rc_del != 0 && rc_del != FWP_E_FILTER_NOT_FOUND.0 as u32 {
                return Err(format!("更新旧 WFP 规则失败（错误码 0x{rc_del:08X}）"));
            }

            let mut v6_mask = global_unicast_v6_mask();
            let mut conditions = [
                FWPM_FILTER_CONDITION0 {
                    fieldKey: FWPM_CONDITION_ALE_APP_ID,
                    matchType: FWP_MATCH_EQUAL,
                    conditionValue: FWP_CONDITION_VALUE0 {
                        r#type: FWP_BYTE_BLOB_TYPE,
                        Anonymous: FWP_CONDITION_VALUE0_0 {
                            byteBlob: app_id_guard.0,
                        },
                    },
                },
                FWPM_FILTER_CONDITION0 {
                    fieldKey: FWPM_CONDITION_IP_REMOTE_ADDRESS,
                    matchType: FWP_MATCH_EQUAL,
                    conditionValue: FWP_CONDITION_VALUE0 {
                        r#type: FWP_V6_ADDR_MASK,
                        Anonymous: FWP_CONDITION_VALUE0_0 {
                            v6AddrMask: &mut v6_mask,
                        },
                    },
                },
            ];

            let mut filter_name = str_to_wide_null("KuroHub: Block Wuthering Waves Global IPv6");
            let mut filter_desc = str_to_wide_null(
                "Blocks outbound 2000::/3 IPv6 for Wuthering Waves Global Client-Win64-Shipping.exe",
            );
            let mut filter_prov_key = KUROHUB_WFP_PROVIDER_KEY;
            let filter = FWPM_FILTER0 {
                filterKey: KUROHUB_WFP_GP_IPV6_FILTER_KEY,
                displayData: FWPM_DISPLAY_DATA0 {
                    name: PWSTR(filter_name.as_mut_ptr()),
                    description: PWSTR(filter_desc.as_mut_ptr()),
                },
                flags: FWPM_FILTER_FLAG_PERSISTENT,
                providerKey: &mut filter_prov_key,
                layerKey: FWPM_LAYER_ALE_AUTH_CONNECT_V6,
                subLayerKey: KUROHUB_WFP_SUBLAYER_KEY,
                weight: FWP_VALUE0 {
                    r#type: FWP_EMPTY,
                    ..Default::default()
                },
                numFilterConditions: conditions.len() as u32,
                filterCondition: conditions.as_mut_ptr(),
                action: FWPM_ACTION0 {
                    r#type: FWP_ACTION_BLOCK,
                    ..Default::default()
                },
                ..Default::default()
            };

            let rc_f = unsafe { FwpmFilterAdd0(engine.0, &filter, None, None) };
            if rc_f != 0 {
                return Err(format!("写入 WFP IPv6 拦截规则失败（错误码 0x{rc_f:08X}）"));
            }
            Ok(())
        })();

        match txn_res {
            Ok(()) => {
                let rc_c = unsafe { FwpmTransactionCommit0(engine.0) };
                if rc_c != 0 {
                    unsafe {
                        let _ = FwpmTransactionAbort0(engine.0);
                    }
                    return Err(format!("提交 WFP 事务失败（错误码 0x{rc_c:08X}）"));
                }
                Ok(format!(
                    "已通过 Windows 内核 WFP 对国际服单独禁用 IPv6（{}）",
                    exe.display()
                ))
            }
            Err(e) => {
                unsafe {
                    let _ = FwpmTransactionAbort0(engine.0);
                }
                Err(e)
            }
        }
    } else {
        let engine = open_wfp_engine()
            .map_err(|rc| format!("打开 Windows 基础筛选引擎（BFE）失败（错误码 0x{rc:08X}）"))?;

        let rc = unsafe { FwpmTransactionBegin0(engine.0, 0) };
        if rc != 0 {
            return Err(format!("开启 WFP 事务失败（错误码 0x{rc:08X}）"));
        }

        let txn_res = (|| -> Result<(), String> {
            let rc_f =
                unsafe { FwpmFilterDeleteByKey0(engine.0, &KUROHUB_WFP_GP_IPV6_FILTER_KEY) };
            if rc_f != 0 && rc_f != FWP_E_FILTER_NOT_FOUND.0 as u32 {
                return Err(format!("移除 WFP IPv6 拦截规则失败（错误码 0x{rc_f:08X}）"));
            }

            let rc_s =
                unsafe { FwpmSubLayerDeleteByKey0(engine.0, &KUROHUB_WFP_SUBLAYER_KEY) };
            if rc_s != 0
                && rc_s != FWP_E_SUBLAYER_NOT_FOUND.0 as u32
                && rc_s != FWP_E_IN_USE.0 as u32
            {
                return Err(format!("清理 WFP SubLayer 失败（错误码 0x{rc_s:08X}）"));
            }

            let rc_p =
                unsafe { FwpmProviderDeleteByKey0(engine.0, &KUROHUB_WFP_PROVIDER_KEY) };
            if rc_p != 0
                && rc_p != FWP_E_PROVIDER_NOT_FOUND.0 as u32
                && rc_p != FWP_E_IN_USE.0 as u32
            {
                return Err(format!("清理 WFP Provider 失败（错误码 0x{rc_p:08X}）"));
            }
            Ok(())
        })();

        match txn_res {
            Ok(()) => {
                let rc_c = unsafe { FwpmTransactionCommit0(engine.0) };
                if rc_c != 0 {
                    unsafe {
                        let _ = FwpmTransactionAbort0(engine.0);
                    }
                    return Err(format!("提交 WFP 清理事务失败（错误码 0x{rc_c:08X}）"));
                }
                Ok("已恢复鸣潮国际服 IPv6（已彻底清除 KuroHub WFP 拦截规则）".to_string())
            }
            Err(e) => {
                unsafe {
                    let _ = FwpmTransactionAbort0(engine.0);
                }
                Err(e)
            }
        }
    }
}

/// 按 Windows CreateProcess / CommandLineToArgvW 规则转义单个参数
fn quote_win_arg(arg: &str) -> String {
    if !arg.is_empty() && !arg.chars().any(|c| c == ' ' || c == '\t' || c == '"') {
        return arg.to_string();
    }
    let mut out = String::with_capacity(arg.len() + 2);
    out.push('"');
    let mut backslashes = 0usize;
    for ch in arg.chars() {
        if ch == '\\' {
            backslashes += 1;
        } else if ch == '"' {
            for _ in 0..(backslashes * 2 + 1) {
                out.push('\\');
            }
            out.push('"');
            backslashes = 0;
        } else {
            for _ in 0..backslashes {
                out.push('\\');
            }
            backslashes = 0;
            out.push(ch);
        }
    }
    for _ in 0..(backslashes * 2) {
        out.push('\\');
    }
    out.push('"');
    out
}

fn parse_cli_args(args: &[String]) -> Option<Result<CliAction, String>> {
    let pos = args.iter().position(|a| a == CLI_FLAG)?;
    let sub = args.get(pos + 1).map(|s| s.as_str()).unwrap_or("");
    let mut exe: Option<PathBuf> = None;
    let mut out: Option<PathBuf> = None;
    let mut i = pos + 2;
    while i < args.len() {
        match args[i].as_str() {
            "--exe" => {
                if let Some(v) = args.get(i + 1) {
                    exe = Some(PathBuf::from(v));
                    i += 2;
                    continue;
                }
            }
            "--out" => {
                if let Some(v) = args.get(i + 1) {
                    out = Some(PathBuf::from(v));
                    i += 2;
                    continue;
                }
            }
            _ => {}
        }
        i += 1;
    }

    match sub {
        "enable" => match (exe, out) {
            (Some(e), Some(o)) => Some(Ok(CliAction::Enable { exe: e, out: o })),
            _ => Some(Err("缺少 --exe 或 --out 参数".to_string())),
        },
        "disable" => match out {
            Some(o) => Some(Ok(CliAction::Disable { out: o })),
            None => Some(Err("缺少 --out 参数".to_string())),
        },
        "status" => Some(Ok(CliAction::Status { exe, out })),
        other => Some(Err(format!("未知子命令: {other}"))),
    }
}

/// 在 `main()` 最顶部（单实例守卫之前）检测是否为提权辅助调用；若是则执行完毕后直接返回退出码
pub fn maybe_handle_cli_helper() -> Option<i32> {
    let args: Vec<String> = std::env::args().collect();
    let parsed = parse_cli_args(&args)?;

    match parsed {
        Ok(CliAction::Enable { exe, out }) => {
            let payload = match apply_wfp_direct(true, Some(&exe)) {
                Ok(msg) => HelperOutput {
                    ok: true,
                    message: msg,
                    active: Some(true),
                },
                Err(e) => HelperOutput {
                    ok: false,
                    message: e,
                    active: None,
                },
            };
            if let Ok(json) = serde_json::to_string(&payload) {
                let _ = fs::write(&out, json);
            }
            Some(if payload.ok { 0 } else { 1 })
        }
        Ok(CliAction::Disable { out }) => {
            let payload = match apply_wfp_direct(false, None) {
                Ok(msg) => HelperOutput {
                    ok: true,
                    message: msg,
                    active: Some(false),
                },
                Err(e) => HelperOutput {
                    ok: false,
                    message: e,
                    active: None,
                },
            };
            if let Ok(json) = serde_json::to_string(&payload) {
                let _ = fs::write(&out, json);
            }
            Some(if payload.ok { 0 } else { 1 })
        }
        Ok(CliAction::Status { exe, out }) => {
            let probe = query_wfp_kernel_state(exe.as_deref());
            let (ok, active, msg) = match probe {
                KernelWfpProbe::Active {
                    matches_expected_exe,
                    nt_app_id,
                } => (
                    true,
                    Some(true),
                    format!(
                        "WFP active (matches={matches_expected_exe:?}, app_id={})",
                        nt_app_id.unwrap_or_default()
                    ),
                ),
                KernelWfpProbe::Inactive => (true, Some(false), "WFP inactive".to_string()),
                KernelWfpProbe::Unreadable(rc) => {
                    (false, None, format!("WFP unreadable (0x{rc:08X})"))
                }
            };
            let payload = HelperOutput {
                ok,
                message: msg,
                active,
            };
            if let Some(o) = out {
                if let Ok(json) = serde_json::to_string(&payload) {
                    let _ = fs::write(&o, json);
                }
            }
            Some(if ok { 0 } else { 1 })
        }
        Err(_) => Some(2),
    }
}

/// 按需提权执行 WFP 修改：若当前已是管理员则直接执行；否则通过 UAC 拉起自身轻量 CLI 子进程
fn run_elevated_wfp(enable: bool, exe_path: Option<&Path>) -> Result<String, String> {
    if is_process_elevated() {
        return apply_wfp_direct(enable, exe_path);
    }

    let self_exe =
        std::env::current_exe().map_err(|e| format!("获取当前程序路径失败: {e}"))?;
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let out_path = std::env::temp_dir().join(format!(
        "kurohub_wfp_{}_{}.json",
        std::process::id(),
        nonce
    ));

    let mut params = vec![
        CLI_FLAG.to_string(),
        if enable { "enable" } else { "disable" }.to_string(),
    ];
    if let Some(exe) = exe_path {
        params.push("--exe".to_string());
        params.push(quote_win_arg(&exe.to_string_lossy()));
    }
    params.push("--out".to_string());
    params.push(quote_win_arg(&out_path.to_string_lossy()));
    let param_str = params.join(" ");

    let verb_w = str_to_wide_null("runas");
    let file_w = to_wide_null(self_exe.as_os_str());
    let params_w = str_to_wide_null(&param_str);

    let mut sei = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS,
        lpVerb: PCWSTR(verb_w.as_ptr()),
        lpFile: PCWSTR(file_w.as_ptr()),
        lpParameters: PCWSTR(params_w.as_ptr()),
        nShow: SW_HIDE.0,
        ..Default::default()
    };

    let exec_res = unsafe { ShellExecuteExW(&mut sei) };
    if exec_res.is_err() {
        let _ = fs::remove_file(&out_path);
        let err = unsafe { GetLastError() };
        if err == ERROR_CANCELLED {
            return Err("已取消管理员授权，国际服 IPv6 设置未变更".to_string());
        }
        return Err(format!("请求管理员权限失败（错误码 {}）", err.0));
    }

    let mut exit_code: u32 = 1;
    if !sei.hProcess.is_invalid() {
        unsafe {
            let _ = WaitForSingleObject(sei.hProcess, 30_000);
            let _ = GetExitCodeProcess(sei.hProcess, &mut exit_code);
            let _ = CloseHandle(sei.hProcess);
        }
    }

    let text = fs::read_to_string(&out_path).ok();
    let _ = fs::remove_file(&out_path);

    if let Some(raw) = text {
        if let Ok(parsed) = serde_json::from_str::<HelperOutput>(&raw) {
            return if parsed.ok {
                Ok(parsed.message)
            } else {
                Err(parsed.message)
            };
        }
    }

    if exit_code == 0 {
        Ok(if enable {
            "已对鸣潮国际服单独禁用 IPv6".to_string()
        } else {
            "已恢复鸣潮国际服 IPv6".to_string()
        })
    } else {
        Err(format!(
            "执行国际服 IPv6 内核配置未返回结果（退出码 {exit_code}）"
        ))
    }
}

fn is_wuwa_client_running() -> bool {
    scan_running_game_processes()
        .iter()
        .any(|p| p.name.eq_ignore_ascii_case("client-win64-shipping.exe"))
}

/// 查询当前国际服 IPv6 拦截状态（非管理员也能直接读取内核 BFE 实况）
pub fn get_status(cfg: &AppConfig, gp_path_override: Option<&str>) -> GpIpv6Status {
    let raw_gp = gp_path_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(cfg.gp_path.trim());

    let exe = resolve_gp_client_exe(raw_gp);
    let exe_exists = exe.as_deref().map(Path::is_file).unwrap_or(false);
    let exe_str = exe.as_ref().map(|p| p.to_string_lossy().to_string());

    let probe = query_wfp_kernel_state(exe.as_deref());
    let cfg_applied = (!cfg.gp_block_ipv6_exe.trim().is_empty())
        .then(|| cfg.gp_block_ipv6_exe.trim().to_string());

    let (enabled, verified_by_kernel, applied_exe_path, path_mismatch) = match probe {
        KernelWfpProbe::Active {
            matches_expected_exe,
            nt_app_id,
        } => {
            let mismatch = match matches_expected_exe {
                Some(m) => !m,
                None => match (&exe_str, &cfg_applied) {
                    (Some(cur), Some(app)) => normalize_path_cmp(cur) != normalize_path_cmp(app),
                    (None, _) => true,
                    _ => false,
                },
            };
            let display_applied = cfg_applied.or(nt_app_id);
            (true, true, display_applied, mismatch)
        }
        KernelWfpProbe::Inactive => (false, true, None, false),
        KernelWfpProbe::Unreadable(_) => {
            let mismatch = cfg.gp_block_ipv6
                && match (&exe_str, &cfg_applied) {
                    (Some(cur), Some(app)) => normalize_path_cmp(cur) != normalize_path_cmp(app),
                    (None, _) => true,
                    _ => false,
                };
            (cfg.gp_block_ipv6, false, cfg_applied, mismatch)
        }
    };

    GpIpv6Status {
        enabled,
        verified_by_kernel,
        exe_path: exe_str,
        exe_exists,
        applied_exe_path,
        path_mismatch,
        game_running: is_wuwa_client_running(),
    }
}

/// 开启或关闭鸣潮国际服单独 IPv6 拦截，并同步持久化配置
pub fn set_enabled(
    cfg: &mut AppConfig,
    enable: bool,
    gp_path_override: Option<&str>,
) -> Result<(GpIpv6Status, String), String> {
    let raw_gp = gp_path_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(cfg.gp_path.trim())
        .to_string();

    let exe = resolve_gp_client_exe(&raw_gp);
    if enable {
        let Some(ref exe_p) = exe else {
            return Err("请先配置国际服游戏目录，再开启国际服禁用 IPv6".to_string());
        };
        if !exe_p.is_file() {
            return Err(format!(
                "未找到国际服主程序：{}，请先核对国际服游戏目录",
                exe_p.display()
            ));
        }
    }

    let mut msg = run_elevated_wfp(enable, exe.as_deref())?;

    if enable {
        cfg.gp_block_ipv6 = true;
        if let Some(ref exe_p) = exe {
            cfg.gp_block_ipv6_exe = exe_p.to_string_lossy().to_string();
        }
        if cfg.gp_path.trim().is_empty() && !raw_gp.is_empty() {
            cfg.gp_path = raw_gp.clone();
        }
    } else {
        cfg.gp_block_ipv6 = false;
        cfg.gp_block_ipv6_exe.clear();
    }

    let status = get_status(cfg, if raw_gp.is_empty() { None } else { Some(&raw_gp) });
    if status.game_running {
        msg.push_str("；检测到鸣潮运行中，退出重登后生效");
    }
    Ok((status, msg))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn v6_mask_covers_global_unicast_only() {
        let mask = global_unicast_v6_mask();
        assert_eq!(mask.prefixLength, 3);
        assert_eq!(mask.addr[0], 0x20);
        assert!(mask.addr[1..].iter().all(|&b| b == 0));
    }

    #[test]
    fn quote_win_arg_handles_spaces_and_quotes() {
        assert_eq!(quote_win_arg("simple"), "simple");
        assert_eq!(
            quote_win_arg(r"E:\google play\Wuthering Waves\Client-Win64-Shipping.exe"),
            r#""E:\google play\Wuthering Waves\Client-Win64-Shipping.exe""#
        );
        assert_eq!(quote_win_arg(r#"a "b" c\"#), r#""a \"b\" c\\""#);
    }

    #[test]
    fn resolve_gp_client_exe_builds_expected_subpath() {
        let p = resolve_gp_client_exe(r"E:\google play\Wuthering Waves\Wuthering Waves Game")
            .expect("should resolve");
        assert_eq!(
            normalize_path_cmp(&p.to_string_lossy()),
            r"e:\google play\wuthering waves\wuthering waves game\client\binaries\win64\client-win64-shipping.exe"
        );
        assert!(resolve_gp_client_exe("   ").is_none());
    }

    #[test]
    fn parse_cli_args_works_for_all_modes() {
        let enable_args: Vec<String> = vec![
            "KuroHub.exe",
            "--wfp-gp-ipv6",
            "enable",
            "--exe",
            r"E:\google play\Client-Win64-Shipping.exe",
            "--out",
            r"C:\Temp\out.json",
        ]
        .into_iter()
        .map(String::from)
        .collect();
        assert_eq!(
            parse_cli_args(&enable_args),
            Some(Ok(CliAction::Enable {
                exe: PathBuf::from(r"E:\google play\Client-Win64-Shipping.exe"),
                out: PathBuf::from(r"C:\Temp\out.json"),
            }))
        );

        let disable_args: Vec<String> = vec![
            "KuroHub.exe",
            "--wfp-gp-ipv6",
            "disable",
            "--out",
            r"C:\Temp\out.json",
        ]
        .into_iter()
        .map(String::from)
        .collect();
        assert_eq!(
            parse_cli_args(&disable_args),
            Some(Ok(CliAction::Disable {
                out: PathBuf::from(r"C:\Temp\out.json"),
            }))
        );

        let normal_args: Vec<String> = vec!["KuroHub.exe".into(), "--autostart".into()];
        assert!(parse_cli_args(&normal_args).is_none());
    }

    #[test]
    fn compare_app_id_bytes_is_case_insensitive_utf16le() {
        let a: Vec<u8> = to_wide_null(OsStr::new(
            r"\device\harddiskvolume3\google play\Client-Win64-Shipping.exe",
        ))
        .into_iter()
        .flat_map(|u| u.to_le_bytes())
        .collect();
        let b: Vec<u8> = to_wide_null(OsStr::new(
            r"\Device\HarddiskVolume3\Google Play\client-win64-shipping.exe",
        ))
        .into_iter()
        .flat_map(|u| u.to_le_bytes())
        .collect();
        assert!(compare_app_id_bytes(&a, &b));
    }
}
