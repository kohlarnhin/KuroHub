use crate::avatars::{get_role_avatars as load_index, RoleAvatarIndex};
use crate::config::load_config;

/// 角色 / 武器头像索引（resourceId 与名称 → 头像地址）
#[tauri::command]
pub async fn get_role_avatars(force: Option<bool>) -> Result<RoleAvatarIndex, String> {
    let cfg = load_config();
    load_index(&cfg, force.unwrap_or(false)).await
}
