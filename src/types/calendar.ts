export interface VersionTimelineInfo {
  version_code: string;
  version_name: string;
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  total_days: number;
  next_maint_time: string;
  next_open_time: string;
  next_open_unix: number;
  calendar_image_url: string;
}

export interface CalendarBanner {
  id: string;
  title: string;
  category: "char_up" | "weapon_up" | "reverb_char" | "reverb_weapon" | string;
  five_stars: string[];
  four_stars: string[];
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  icon_urls: string[];
  poster_url?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  category: "double_drop" | "signin" | "battlepass" | "event" | string;
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  image_url: string;
  link_url: string;
  wiki_entry_id?: string;
}

export interface WikiDetailSection {
  title: string;
  text: string;
}

export interface WikiEventDetail {
  entry_id: string;
  title: string;
  cover_url: string;
  sections: WikiDetailSection[];
  wiki_url: string;
}

export interface MatrixOfficialInfo {
  cycle_label: string;
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  from_notice: boolean;
}

export interface OfficialCalendarSnapshot {
  fetched_at: string;
  fetched_unix: number;
  version: VersionTimelineInfo;
  matrix: MatrixOfficialInfo;
  banners: CalendarBanner[];
  events: CalendarEvent[];
  featured_poster_url?: string;
  featured_portrait_url?: string;
}

export interface EndgameCycleItem {
  id: "tower" | "whiwa" | "matrix" | string;
  name: string;
  subtitle: string;
  cycle_key: string;
  start_time: string;
  end_time: string;
  start_unix: number;
  end_unix: number;
  calibratable: boolean;
  source_note: string;
  completed_accounts: string[];
}

export interface ResetCountdownItem {
  id: string;
  name: string;
  desc: string;
  next_reset_time: string;
  next_reset_unix: number;
}

export interface CalendarResponse {
  snapshot: OfficialCalendarSnapshot;
  endgame_cycles: EndgameCycleItem[];
  resets: ResetCountdownItem[];
  from_cache: boolean;
  fetch_warning: string | null;
  tower_anchor_date: string;
  whiwa_anchor_date: string;
}
