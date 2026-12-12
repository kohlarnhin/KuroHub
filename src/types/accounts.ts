import type { GachaAccountSummary, ScannedGachaUrl } from "./gacha";

export interface MachineAccountInfo {
  account_key: string;
  uid: string;
  region: "cn" | "global" | string;
  server_id: string;
  server_label: string;
  game_id: string;
  role_name: string;
  role_level: number | null;
  alias: string;
  notes: string;
  pinned: boolean;
  is_main?: boolean;
  sort_order?: number | null;
  hidden: boolean;
  channels: string[];
  recently_logged_in_channels: string[];
  last_login_unix: number;
  last_login_time: string;
  is_active: boolean;
  astrite_snapshot: number | null;
  astrite_snapshot_time: string;
  tower_season: number | null;
  ship_tower_season: number | null;
  title_count: number;
  gacha_pool_opened: number;
  gamepad_seconds: number;
  gacha_archived: boolean;
  gacha_summary: GachaAccountSummary | null;
  scanned_gacha_url: ScannedGachaUrl | null;
}

export interface MachineAccountsReport {
  accounts: MachineAccountInfo[];
  total_discovered: number;
  active_count: number;
  archived_gacha_count: number;
  cn_count: number;
  global_count: number;
  scanned_at: string;
}

export interface CachedActiveProfile {
  account_key: string;
  uid: string;
  alias: string;
  role_name: string;
  is_main?: boolean;
  sort_order?: number | null;
}
