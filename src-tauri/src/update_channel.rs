//! 更新通道与版本选择（纯逻辑，无平台依赖，便于单元测试）
//!
//! 版本规则：
//! - 正式版：`1.0.3`
//! - 预览版：在最新正式版的「下一个版本号」上迭代，例如最新正式版 1.0.3 时预览版为
//!   `1.0.5-b1`、`1.0.5-b2` ……，最终发布正式版 `1.0.5`。
//!   排序（标准语义化版本）：`1.0.3 < 1.0.5-b1 < 1.0.5-b2 < 1.0.5`
//!
//! 通道规则：
//! - 预览开关关闭：只会更新到正式版
//! - 预览开关开启：正式版与预览版都会参与，取最新的那个
//! - 只允许向上更新，永不降级；可跨版本更新
//! - 必经版本：Release 说明里带 `<!-- kurohub:required -->` 标记的版本，
//!   低于它的用户必须先更新到它，之后才能继续更新到更高版本

use std::cmp::Ordering;

/// Release 说明中的必经版本标记
pub const REQUIRED_MARKER: &str = "kurohub:required";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AppVersion {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
    /// 0 = 正式版；N = 预览版 bN
    pub beta: u64,
}

impl AppVersion {
    pub fn parse(raw: &str) -> Option<AppVersion> {
        let s = raw.trim().trim_start_matches(['v', 'V']);
        let s = s.split('+').next().unwrap_or("");
        let (core, pre) = match s.split_once('-') {
            Some((c, p)) => (c, Some(p)),
            None => (s, None),
        };
        let mut nums = core.split('.');
        let major = nums.next()?.parse::<u64>().ok()?;
        let minor = nums.next().unwrap_or("0").parse::<u64>().ok()?;
        let patch = nums.next().unwrap_or("0").parse::<u64>().ok()?;
        if nums.next().is_some() {
            return None;
        }
        let beta = match pre {
            None => 0,
            Some(p) => {
                let p = p.trim().to_ascii_lowercase();
                let digits = p
                    .strip_prefix("beta.")
                    .or_else(|| p.strip_prefix("beta"))
                    .or_else(|| p.strip_prefix("b."))
                    .or_else(|| p.strip_prefix('b'))?;
                let n = digits.parse::<u64>().ok()?;
                if n == 0 {
                    return None;
                }
                n
            }
        };
        Some(AppVersion {
            major,
            minor,
            patch,
            beta,
        })
    }

    pub fn is_preview(&self) -> bool {
        self.beta > 0
    }
}

impl PartialOrd for AppVersion {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for AppVersion {
    fn cmp(&self, other: &Self) -> Ordering {
        // 预览版排在同号正式版之前：1.0.5-b1 < 1.0.5-b2 < 1.0.5
        let rank = |b: u64| if b == 0 { u64::MAX } else { b };
        (self.major, self.minor, self.patch, rank(self.beta)).cmp(&(
            other.major,
            other.minor,
            other.patch,
            rank(other.beta),
        ))
    }
}

impl std::fmt::Display for AppVersion {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        if self.beta > 0 {
            write!(f, "{}.{}.{}-b{}", self.major, self.minor, self.patch, self.beta)
        } else {
            write!(f, "{}.{}.{}", self.major, self.minor, self.patch)
        }
    }
}

/// 比较两个版本号字符串；无法解析的一方视为最小
#[allow(dead_code)]
pub fn compare_versions(a: &str, b: &str) -> Ordering {
    match (AppVersion::parse(a), AppVersion::parse(b)) {
        (Some(x), Some(y)) => x.cmp(&y),
        (Some(_), None) => Ordering::Greater,
        (None, Some(_)) => Ordering::Less,
        (None, None) => Ordering::Equal,
    }
}

/// 一个可供选择的发布版本（已从 GitHub Release 中解析出来）
#[derive(Debug, Clone)]
pub struct ReleaseCandidate {
    pub version: AppVersion,
    /// GitHub 上标记为 prerelease，或版本号带 -bN
    pub is_preview: bool,
    /// 必经版本
    pub required: bool,
    /// 是否带可下载的 KuroHub.exe
    pub has_asset: bool,
    /// 在原始列表中的下标，供调用方取回完整 Release 信息
    pub index: usize,
}

#[derive(Debug, Clone)]
pub struct UpdateSelection {
    /// 本次应更新到的版本（None = 已是最新）
    pub target: Option<ReleaseCandidate>,
    /// 当前通道下可见的最高版本（可能因必经版本而暂时到不了）
    pub newest: Option<ReleaseCandidate>,
    /// target 因必经版本而停在 newest 之前
    pub blocked_by_required: bool,
}

pub fn release_is_required(body: &str) -> bool {
    body.contains(REQUIRED_MARKER)
}

/// 选择更新目标
///
/// 1. 只看比当前版本更高的版本（永不降级）
/// 2. 预览开关关闭时排除所有预览版
/// 3. 从低到高逐个前进，遇到必经版本就停在它（必须先装它）
pub fn select_update(
    current: &str,
    preview_enabled: bool,
    releases: &[ReleaseCandidate],
) -> UpdateSelection {
    let cur = AppVersion::parse(current).unwrap_or(AppVersion {
        major: 0,
        minor: 0,
        patch: 0,
        beta: 0,
    });

    let mut eligible: Vec<&ReleaseCandidate> = releases
        .iter()
        .filter(|r| r.has_asset)
        .filter(|r| r.version > cur)
        .filter(|r| preview_enabled || !(r.is_preview || r.version.is_preview()))
        .collect();
    eligible.sort_by(|a, b| a.version.cmp(&b.version));
    eligible.dedup_by(|a, b| a.version == b.version);

    let newest = eligible.last().map(|r| (*r).clone());
    let mut target: Option<ReleaseCandidate> = None;
    for r in &eligible {
        target = Some((*r).clone());
        if r.required {
            break;
        }
    }
    let blocked_by_required = match (&target, &newest) {
        (Some(t), Some(n)) => t.version < n.version,
        _ => false,
    };

    UpdateSelection {
        target,
        newest,
        blocked_by_required,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(s: &str) -> AppVersion {
        AppVersion::parse(s).unwrap()
    }

    fn rel(ver: &str, pre: bool, required: bool) -> ReleaseCandidate {
        ReleaseCandidate {
            version: v(ver),
            is_preview: pre,
            required,
            has_asset: true,
            index: 0,
        }
    }

    #[test]
    fn parse_and_order() {
        assert_eq!(v("v1.0.3"), v("1.0.3"));
        assert!(v("1.0.5-b1") < v("1.0.5"));
        assert!(v("1.0.5-b1") > v("1.0.3"));
        assert!(v("1.0.5-b2") > v("1.0.5-b1"));
        assert!(v("1.0.5") > v("1.0.5-b9"));
        assert!(v("1.0.6") > v("1.0.5-b9"));
        assert!(v("1.0.10") > v("1.0.9"));
        assert!(v("1.1.0") > v("1.0.99"));
        assert_eq!(v("1.0.3-beta2"), v("1.0.3-b2"));
        assert_eq!(v("1.0.3-b2").to_string(), "1.0.3-b2");
        assert!(AppVersion::parse("1.0.3-rc1").is_none());
        assert!(AppVersion::parse("1.0.3-b0").is_none());
        assert!(AppVersion::parse("abc").is_none());
        assert_eq!(compare_versions("1.0.2", "1.0.3"), Ordering::Less);
    }

    #[test]
    fn stable_channel_ignores_previews() {
        let rs = vec![
            rel("1.0.3", false, false),
            rel("1.0.5-b1", true, false),
            rel("1.0.5-b2", true, false),
        ];
        let s = select_update("1.0.2", false, &rs);
        assert_eq!(s.target.unwrap().version, v("1.0.3"));
        let s = select_update("1.0.3", false, &rs);
        assert!(s.target.is_none());
    }

    #[test]
    fn preview_channel_takes_newest_of_both() {
        let rs = vec![
            rel("1.0.3", false, false),
            rel("1.0.5-b1", true, false),
            rel("1.0.5-b2", true, false),
        ];
        assert_eq!(select_update("1.0.2", true, &rs).target.unwrap().version, v("1.0.5-b2"));
        assert_eq!(select_update("1.0.3", true, &rs).target.unwrap().version, v("1.0.5-b2"));
        assert_eq!(select_update("1.0.5-b1", true, &rs).target.unwrap().version, v("1.0.5-b2"));
        // 预览版最终发布正式版，预览用户能升到正式版
        let mut rs2 = rs.clone();
        rs2.push(rel("1.0.5", false, false));
        assert_eq!(select_update("1.0.5-b2", true, &rs2).target.unwrap().version, v("1.0.5"));
        assert_eq!(select_update("1.0.5-b2", false, &rs2).target.unwrap().version, v("1.0.5"));
    }

    #[test]
    fn preview_user_with_switch_off_never_downgrades() {
        let rs = vec![rel("1.0.3", false, false), rel("1.0.5-b2", true, false)];
        // 关掉开关：1.0.3 正式版比 1.0.5-b2 低，不会降级
        assert!(select_update("1.0.5-b2", false, &rs).target.is_none());
        let rs2 = vec![rel("1.0.3", false, false), rel("1.0.5", false, false)];
        assert_eq!(select_update("1.0.5-b2", false, &rs2).target.unwrap().version, v("1.0.5"));
    }

    #[test]
    fn never_downgrade() {
        let rs = vec![rel("1.0.1", false, false), rel("1.0.2", false, false)];
        assert!(select_update("1.0.3", true, &rs).target.is_none());
    }

    #[test]
    fn cross_version_skip() {
        let rs = vec![rel("1.0.6", false, false), rel("1.0.7", false, false), rel("1.0.9", false, false)];
        assert_eq!(select_update("1.0.5", false, &rs).target.unwrap().version, v("1.0.9"));
    }

    #[test]
    fn required_version_is_a_stepping_stone() {
        let rs = vec![
            rel("1.0.6", false, false),
            rel("1.0.7", false, true),
            rel("1.0.8", false, false),
            rel("1.0.9", false, false),
        ];
        let s = select_update("1.0.5", false, &rs);
        assert_eq!(s.target.as_ref().unwrap().version, v("1.0.7"));
        assert_eq!(s.newest.as_ref().unwrap().version, v("1.0.9"));
        assert!(s.blocked_by_required);
        // 装上必经版本后可以继续跨到最新
        let s = select_update("1.0.7", false, &rs);
        assert_eq!(s.target.unwrap().version, v("1.0.9"));
        assert!(!s.blocked_by_required);
    }

    #[test]
    fn missing_asset_is_skipped() {
        let mut r = rel("1.0.4", false, false);
        r.has_asset = false;
        let rs = vec![rel("1.0.3", false, false), r];
        assert_eq!(select_update("1.0.2", false, &rs).target.unwrap().version, v("1.0.3"));
    }

    #[test]
    fn marker() {
        assert!(release_is_required("说明\n<!-- kurohub:required -->\n"));
        assert!(!release_is_required("普通版本"));
    }
}
