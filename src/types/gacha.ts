export interface GachaRecord {
  card_pool_type: number;
  resource_id: number;
  quality_level: number;
  resource_type: string;
  name: string;
  count: number;
  time: string;
}

export interface RecentFiveStarBadge {
  name: string;
  pity: number;
  time: string;
  pool_type: number;
}

export interface GachaAccountSummary {
  account_key: string;
  uid: string;
  region: "cn" | "global" | string;
  server_label: string;
  alias: string;
  role_name?: string;
  role_level?: number | null;
  source_channel: string;
  last_updated: string;
  total_pulls: number;
  five_star_count: number;
  avg_five_star_pity: number;
  char_up_pity: number;
  char_up_cap: number;
  weapon_up_pity: number;
  weapon_up_cap: number;
  win_5050_rate: number;
  total_5050_count: number;
  recent_five_stars: RecentFiveStarBadge[];
}

export interface ScannedGachaUrl {
  channel_id: string;
  channel_label: string;
  uid: string;
  region: "cn" | "global" | string;
  server_id: string;
  server_label: string;
  card_pool_id: string;
  record_id: string;
  language_code: string;
  raw_url: string;
  source_file: string;
  file_mtime: string;
  file_mtime_unix: number;
}

export interface FiveStarEntry {
  name: string;
  resource_id: number;
  resource_type: string;
  pity: number;
  time: string;
  outcome: "up_won" | "up_guaranteed" | "off_banner" | "normal" | string;
}

export interface PoolAnalysis {
  pool_type: number;
  pool_name: string;
  short_name: string;
  has_5050: boolean;
  pity_cap: number;
  total_pulls: number;
  current_pity: number;
  current_four_pity: number;
  five_star_count: number;
  four_star_count: number;
  three_star_count: number;
  five_star_rate: number;
  four_star_rate: number;
  avg_five_star_pity: number;
  avg_up_five_star_pity: number;
  up_five_star_count: number;
  won_5050_count: number;
  total_5050_count: number;
  win_5050_rate: number;
  next_is_guaranteed: boolean;
  five_stars: FiveStarEntry[];
  records: GachaRecord[];
}

export interface GachaAccountAnalysis {
  account_key: string;
  uid: string;
  region: "cn" | "global" | string;
  server_label: string;
  alias: string;
  role_name?: string;
  role_level?: number | null;
  source_channel: string;
  last_updated: string;
  total_pulls: number;
  total_astrite: number;
  total_five_stars: number;
  total_four_stars: number;
  overall_avg_pity: number;
  overall_won_5050: number;
  overall_total_5050: number;
  overall_win_5050_rate: number;
  overall_avg_up_pity: number;
  overall_avg_four_pity: number;
  luck_rank: string;
  luck_desc: string;
  pools: PoolAnalysis[];
}

export interface GachaFetchResult {
  account_key: string;
  uid: string;
  region: string;
  server_label: string;
  fetched_total: number;
  newly_added: number;
  total_saved: number;
  message: string;
}

export interface GachaProgressEvent {
  stage: string;
  pool_name: string;
  current: number;
  total: number;
}
