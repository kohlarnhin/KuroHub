export interface KuroBbsRole {
  game_id: number; // 3 = 鸣潮, 2 = 战双帕弥什
  game_name: string;
  role_id: string;
  role_name: string;
  server_id: string;
  server_name: string;
  role_level: number | null;
  enabled_signin: boolean;
  last_signin_date: string;
  last_signin_status: "ok" | "already" | "error" | "" | string;
  last_signin_msg: string;
}

export interface KuroBbsAccountView {
  id: string;
  user_id: string;
  user_name: string;
  mobile_masked: string;
  head_url: string;
  remark: string;
  auto_signin: boolean;
  signin_bbs: boolean;
  signin_wuwa: boolean;
  signin_pgr: boolean;
  last_bbs_signin_date: string;
  last_bbs_signin_msg: string;
  roles: KuroBbsRole[];
  last_synced_at: string;
  token_invalid: boolean;
  sort_order: number | null;
}

export interface KuroBbsSignLog {
  time: string;
  account_label: string;
  target: string;
  status: "ok" | "already" | "error" | string;
  message: string;
}

export interface KuroBbsStateView {
  auto_signin_enabled: boolean;
  last_auto_run_date: string;
  today: string;
  accounts: KuroBbsAccountView[];
  recent_logs: KuroBbsSignLog[];
}

export interface SmsSendResult {
  status: "sent" | "need_geetest" | string;
  captcha_id: string;
  dev_code: string;
  distinct_id: string;
  message: string;
}

export interface KuroBbsCheckinItem {
  account_id: string;
  account_label: string;
  target: string;
  status: "ok" | "already" | "error" | string;
  message: string;
}

export interface KuroBbsCheckinReport {
  total_tasks: number;
  success_count: number;
  already_count: number;
  failed_count: number;
  summary: string;
  items: KuroBbsCheckinItem[];
  state: KuroBbsStateView;
}

export interface KuroBbsAccountPatch {
  remark?: string | null;
  auto_signin?: boolean | null;
  signin_bbs?: boolean | null;
  signin_wuwa?: boolean | null;
  signin_pgr?: boolean | null;
  toggle_role_game_id?: number | null;
  toggle_role_id?: string | null;
  toggle_role_enabled?: boolean | null;
}

export interface KuroBbsMetricItem {
  key: string;
  name: string;
  cur: number;
  total: number;
  value_text: string;
  unit: string;
  refresh_unix: number;
  status: number;
}

export interface KuroBbsRoleBaseStats {
  level: number | null;
  world_level: number | null;
  active_days: number | null;
  role_num: number | null;
  achievement_count: number | null;
  achievement_star: number | null;
  big_beacon: number | null;
  small_beacon: number | null;
  total_chests: number | null;
}

export interface KuroBbsResourcePeriodOption {
  title: string;
  index: number;
}

export interface KuroBbsResourceSource {
  source_type: string;
  num: number;
}

export interface KuroBbsResourceBriefing {
  scope: "version" | "month" | "week" | string;
  period_index: number;
  period_title: string;
  total_star: number;
  total_coin: number;
  star_list: KuroBbsResourceSource[];
  coin_list: KuroBbsResourceSource[];
  copy_writing: string;
  versions: KuroBbsResourcePeriodOption[];
  months: KuroBbsResourcePeriodOption[];
  weeks: KuroBbsResourcePeriodOption[];
}

export interface KuroBbsRoleDetailReport {
  account_id: string;
  game_id: number;
  game_name: string;
  role_id: string;
  role_name: string;
  server_name: string;
  server_time: number;
  fetched_at: string;
  daily_metrics: KuroBbsMetricItem[];
  challenge_metrics: KuroBbsMetricItem[];
  base_stats: KuroBbsRoleBaseStats | null;
  resource_briefing: KuroBbsResourceBriefing | null;
  warnings: string[];
}
