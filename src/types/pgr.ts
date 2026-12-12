export interface PgrEnvironment {
  game_dir_resolved: string | null;
  launcher_exe: string;
  version: string | null;
  app_id: string | null;
  executable_exists: boolean;
  launcher_exists: boolean;
  is_running: boolean;
}

export interface SavedPgrAccount {
  uid: string;
  role_name: string;
  server_name: string;
  role_level: number | null;
  alias: string;
  notes: string;
  pinned: boolean;
  is_main?: boolean;
  sort_order?: number | null;
  last_login_unix: number;
  last_login_time: string;
}

export interface PgrBossIcon {
  img_url: string;
  entry_id: string;
  tier: string;
}

export interface PgrBannerItem {
  id: string;
  title: string;
  subtitle: string;
  category: "theme" | "arrival_70" | string;
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  images: string[];
  entry_ids: string[];
  link_url: string;
}

export interface PgrEventItem {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  image_url: string;
  link_url: string;
  wiki_entry_id: string;
}

export interface PgrEndgameCycle {
  id: "ppc" | "warzone" | "clash" | "norman" | string;
  name: string;
  subtitle: string;
  cycle_key: string;
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  buff_title: string;
  buff_desc: string;
  cover_url: string;
  boss_icons: PgrBossIcon[];
  completed_accounts: string[];
}

export interface PgrResetItem {
  id: string;
  name: string;
  desc: string;
  next_reset_time: string;
  next_reset_unix: number;
}

export interface PgrWikiSnapshot {
  fetched_at: string;
  fetched_unix: number;
  version_title: string;
  version_cover: string;
  version_start: string;
  version_end: string;
  version_start_unix: number;
  version_end_unix: number;
  banners: PgrBannerItem[];
  events: PgrEventItem[];
  ppc_bosses: PgrBossIcon[];
  clash_buff_title: string;
  clash_buff_desc: string;
  clash_cover: string;
  norman_cover: string;
}

export interface PgrCalendarResponse {
  snapshot: PgrWikiSnapshot;
  endgame_cycles: PgrEndgameCycle[];
  resets: PgrResetItem[];
  from_cache: boolean;
  fetch_warning: string | null;
}

export interface PgrReminderLog {
  time: string;
  kind: "warzone" | "clash" | "test" | string;
  title: string;
  body: string;
}

export interface PgrReminderSlot {
  slot_id: string;
  kind: "warzone" | "clash" | string;
  name: string;
  date: string;
  hour: number;
  time_label: string;
  fire_unix: number;
  status: "pending" | "fired" | "passed" | "disabled" | string;
  title: string;
  body: string;
}

export interface PgrReminderStatusView {
  warzone_enabled: boolean;
  clash_enabled: boolean;
  today: string;
  today_weekday_label: string;
  warzone_is_today: boolean;
  next_warzone_date: string;
  clash_is_today: boolean;
  clash_end_time: string;
  next_clash_remind_date: string;
  today_slots: PgrReminderSlot[];
  recent_logs: PgrReminderLog[];
}

export interface PgrReminderFiredPayload {
  kind: string;
  title: string;
  body: string;
  time: string;
}
