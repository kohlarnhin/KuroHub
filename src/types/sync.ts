export type GameKey = "wuwa" | "pgr";

export type NavKey =
  | "dashboard"
  | "accounts"
  | "gacha"
  | "endgame"
  | "calendar"
  | "resources"
  | "multi_channel"
  | "paths"
  | "cache"
  | "guide"
  | "logs";

export type PgrNavKey =
  | "pgr_home"
  | "pgr_accounts"
  | "pgr_endgame"
  | "pgr_calendar"
  | "pgr_settings"
  | "pgr_logs";

export interface BannerNotice {
  type: "ok" | "error" | "info";
  text: string;
}

export interface AppConfig {
  cn_path: string;
  gp_path: string;
  wegame_path: string;
  cn_launcher_exe: string;
  gp_launcher_exe: string;
  wegame_launcher_exe: string;
  multi_channel_enabled: boolean;
  pgr_path: string;
  pgr_launcher_exe: string;
  sync_mode: "shared_tail_swap" | "independent_copy";
  auto_exit_on_launch: boolean;
  auto_start_enabled: boolean;
  download_concurrency: number;
  custom_proxy: string;
  gp_block_ipv6: boolean;
  gp_block_ipv6_exe: string;
}

export interface GpIpv6Status {
  enabled: boolean;
  verified_by_kernel: boolean;
  exe_path: string | null;
  exe_exists: boolean;
  applied_exe_path: string | null;
  path_mismatch: boolean;
  game_running: boolean;
}

export interface GpIpv6ToggleResult {
  status: GpIpv6Status;
  config: AppConfig;
  message: string;
}

export interface AppState {
  active_disk_state: string;
  cn_version: string | null;
  gp_version: string | null;
  active_tier: string | null;
  last_wegame_sync: string | null;
  last_gp_sync: string | null;
  tail_patch_count: number;
  shared_pak_bytes: number;
  wegame_linked_files: number;
  wegame_linked_bytes: number;
}

export interface LocalCnInfo {
  app_id: string;
  version: string;
  active_tier: string;
  resource_packs: string[];
  has_client_dir: boolean;
  local_manifest_count: number;
}

export interface VolumeInfo {
  volume_root: string;
  fs_type: string;
  total_bytes: number;
  free_bytes: number;
}

export interface RunningProcessInfo {
  pid: number;
  name: string;
  severity: "blocking" | "advisory";
  label: string;
}

export interface DiskStateReport {
  state: "cn" | "global" | "mixed" | "outdated" | "uninitialized";
  wal_pending_target: string | null;
  checked_count: number;
  cn_matches: number;
  gp_matches: number;
  unknown_matches: number;
  broken_gp_links: number;
  patch_version: string | null;
  patch_tier: string | null;
  total_patches: number;
  shared_bytes: number;
}

export interface EnvironmentSummary {
  cn_resolved: string | null;
  gp_launcher_resolved: string | null;
  gp_game_resolved: string | null;
  wegame_resolved: string | null;
  cn_info: LocalCnInfo | null;
  gp_detected_app_id: string | null;
  gp_detected_server_code: string | null;
  volume_info: VolumeInfo | null;
  all_same_volume: boolean;
  volume_warning: string | null;
  wegame_downloading_exists: boolean;
  disk_state: DiskStateReport;
  running_processes: RunningProcessInfo[];
}

export interface WeGameSyncPlan {
  cn_version: string;
  active_tier: string;
  total_shared_files: number;
  total_shared_bytes: number;
  already_linked_files: number;
  already_linked_bytes: number;
  can_dedup_files: number;
  can_dedup_bytes: number;
  missing_link_files: number;
  missing_link_bytes: number;
  wegame_downloading_exists: boolean;
}

export interface GpSyncPlan {
  cn_version: string;
  gp_version: string;
  gp_app_id: string;
  active_tier: string;
  version_mismatch: boolean;
  sync_mode: string;
  total_gp_files: number;
  total_gp_bytes: number;
  already_ready_files: number;
  already_ready_bytes: number;
  exact_hardlink_files: number;
  exact_hardlink_bytes: number;
  tail_patch_files: number;
  tail_patch_bytes: number;
  chunk_reuse_files: number;
  chunk_reuse_local_bytes: number;
  chunk_reuse_download_bytes: number;
  full_download_files: number;
  full_download_bytes: number;
  estimated_download_bytes: number;
  saved_download_bytes: number;
  saved_disk_bytes: number;
}

export interface SyncPlanReport {
  wegame: WeGameSyncPlan | null;
  gp: GpSyncPlan | null;
}

export interface SyncExecutionResult {
  success: boolean;
  summary: string;
  linked_files: number;
  patched_files: number;
  downloaded_files: number;
  downloaded_bytes: number;
  saved_disk_bytes: number;
  saved_download_bytes: number;
  elapsed_secs: number;
}

export interface SwitchResult {
  target_state: string;
  patched_files: number;
  skipped_files: number;
  elapsed_ms: number;
  message: string;
}

export interface ProgressEvent {
  task: string;
  stage: string;
  current_file: string;
  completed_files: number;
  total_files: number;
  done_bytes: number;
  total_bytes: number;
  downloaded_bytes: number;
  speed_bps: number;
  percent: number;
}

export interface LogEntry {
  time: string;
  level: "info" | "ok" | "warn" | "error";
  message: string;
}

export interface TempCacheItem {
  id: string;
  label: string;
  path: string;
  exists: boolean;
  size_bytes: number;
  hint: string;
}

export interface AppMetaInfo {
  version: string;
  repo_url: string;
  data_dir: string;
  db_path: string;
  exe_path: string;
  is_portable: boolean;
  is_preview_build: boolean;
  update_preview: boolean;
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  release_name: string;
  release_notes: string;
  published_at: string;
  html_url: string;
  asset_name: string;
  download_url: string;
  asset_size: number;
  message: string;
  channel: "stable" | "preview";
  is_preview: boolean;
  is_required_step: boolean;
  newest_version: string;
}

export interface UpdateProgressEvent {
  phase: "downloading" | "verifying" | "replacing" | "done" | "error";
  downloaded: number;
  total: number;
  percent: number;
  message: string;
}
