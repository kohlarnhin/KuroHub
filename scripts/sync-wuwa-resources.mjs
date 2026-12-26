#!/usr/bin/env node
/**
 * 从社区维护的 Wuthering Waves Bookkeeping Google Sheet 拉取从开服 1.0 至最新版本的
 * 全勤整版本资源统计，过滤国际服专属项（Discord / Twitch），中文化固定及常见条目，
 * 输出至 data/wuwa-version-resources.json 供 KuroHub 国内免代理直连读取。
 *
 * 兼容两代表格模板：
 * - 新模板（3.4+）：常规周期与小月卡直接填写整版本总额，Notes 在第 6 列，天数在列 G
 * - 旧模板（1.0~3.3）：每日/周常/深塔/小月卡在明细行填写单日或单期值，整版本汇总位于分组头与 Total Paid
 *
 * 零外部依赖，需要 Node.js 18+。
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHEET_ID = "1msSsnWBcXKniykf4rWQCEdk2IQuB9JHy";
const HTMLVIEW_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/htmlview`;
const SHEET_PUBLIC_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, "..", "data", "wuwa-version-resources.json");

// 国际服专属蚊子腿（国服无此项，默认过滤）
const GLOBAL_ONLY_PATTERNS = [
  /^discord\b/i,
  /\bdiscord\s*sign-?in/i,
  /^twitch\s*drops/i,
];

// 精确名称 -> 中文映射
const EXACT_NAME_MAP = new Map([
  // 常规周期
  ["daily activity", "每日活跃度"],
  ["weekly activity", "千道门扉的异想（周常）"],
  ["fantasies of the thousand gateways", "千道门扉的异想（周常）"],
  ["tower of adversity", "逆境深塔"],
  ["tower of adversity: stable zone", "逆境深塔·稳定区（一次性）"],
  ["tower of adversity: experimental zone", "逆境深塔·实验区（一次性）"],
  ["whimpering wastes: chasm & torrents", "冥歌海墟"],
  ["whimpering wastes", "冥歌海墟"],
  ["endstate matrix", "终焉矩阵"],
  ["doubled pawns matrix: pilot", "终焉矩阵（先导期）"],
  ["coral shop", "余波珊瑚商店"],
  ["f2p pioneer podcast", "先约电台（免费版）"],
  ["paid pioneer podcast", "先约电台（付费版）"],
  ["lunite subscription", "月相观测卡（小月卡）"],

  // 邮件与杂项
  ["maintenance compensation", "版本更新维护补偿"],
  ["bug fixes", "问题修复补偿"],
  ["wuthering waves special survey", "版本特别问卷"],
  ["performance survey", "性能体验问卷"],
  ["gaming experience survey", "游戏体验问卷"],
  ["player survey", "玩家调查问卷"],

  // 常驻探索大类
  ["exploration", "大地图探索（宝箱 / 信标 / 潮汐遗产等）"],
  ["exploration progress", "区域探索度奖励"],
  ["trophies", "版本新增成就"],
  ["resonator trials", "共鸣者试用关卡"],
  ["resonator skill trials", "共鸣者技能教学"],
  ["new skill trials", "新机制 / 技能教学"],
  ["tutorial/trial quests", "引导与试炼任务"],
  ["tutorials collection", "图鉴教程收集"],
  ["data bank", "数据坞等级奖励"],
  ["sonance caskets", "声匣交付奖励"],
  ["windchimer", "风铃交付奖励"],

  // 4.0 常见活动与常驻名
  ["gifts of wilderness", "旷野赠礼（七日签到）"],
  ["behold, new federation's tomorrow!", "去见证吧，新联邦的明日"],
  ["new federation: an invitation", "新联邦·启幕邀约"],
  ["sync simulation", "战域交锋"],
  ["traces of the past", "昔影寻踪"],
  ["beyond the waves: sierra buffalo", "踏潮探历·布法罗山脉"],
  ["back to solaris - web event", "索拉里斯回归邀约（网页活动）"],
  ["dream in the shell: limited-time login event", "壳中之梦（限时签到）"],
  ["buffalo gold rush - area exploration event", "布法罗淘金记（区域探索）"],
  ["new fed, old scars - photo collection event", "新邦旧痕（留影收集）"],
  ["mechsuit prime", "铠影跃升"],
  ["strider mechsuit: modding lv 1-20", "隧铠改装等级奖励（Lv.1-20）"],
  ["curated collections counter", "珍藏陈列柜"],
  ["bounties and oddities", "悬赏与奇闻委托"],
  ["tactical hologram: shadow reel", "全息战略：影卷"],
  ["embers of the everbright: pre-registration", "新版本网页预约奖励"],
  ["[compensation] mechsuit energy consumption", "异常问题补偿（隧铠能耗）"],

  // 3.8 常见活动名
  ["gifts of bygone dreams", "旧梦赠礼（七日签到）"],
  ["dreamfield odyssey", "梦境漫游"],
  ["lahai-roi blocks: turnabout", "拉海洛方块·逆转"],
  ["lollo campaign: groundworks", "呜呜企划"],
  ["whither the wind", "风之所向"],
  ["thank you gift (120m downloads)", "下载量里程碑答谢礼"],
]);

// 历史版本中文名（常见大版本对照，未列出的自动回退英文原题或仅展示版本号）
const VERSION_TITLE_ZH_MAP = new Map([
  ["4.0", "归于暮乡的旧痂"],
  ["3.8", "旧梦凋零的百合"],
  ["2.0", "致缄默以欢歌"],
  ["1.4", "暗夜叩响白昼之门"],
  ["1.3", "行至海岸尽头"],
  ["1.2", "天上月华人如愿"],
  ["1.1", "往岁乘霄醒惊蛰"],
  ["1.0", "公测启程"],
]);

function isGlobalOnlyItem(rawName) {
  const s = String(rawName || "").trim();
  return GLOBAL_ONLY_PATTERNS.some((re) => re.test(s));
}

function translateItemName(rawName) {
  const cleaned = String(rawName || "")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";

  const exact = EXACT_NAME_MAP.get(cleaned.toLowerCase());
  if (exact) return exact;

  let m;

  // 千道门扉带次数: Fantasies of the Thousand Gateways (x5)
  if ((m = cleaned.match(/^fantasies of the thousand gateways\s*\((x\d+)\)/i))) {
    return `千道门扉的异想（周常 ${m[1]}）`;
  }

  // 终焉矩阵带周期名
  if ((m = cleaned.match(/^endstate matrix\s*[:：]\s*(.+)$/i))) {
    return `终焉矩阵（${m[1].trim()}）`;
  }

  // 前瞻直播兑换码: Redeem Codes 4.1 Livestream
  if ((m = cleaned.match(/^redeem codes\s+([\d.]+)\s+livestream/i))) {
    return `${m[1]} 前瞻直播兑换码`;
  }
  if (/^redeem codes/i.test(cleaned)) {
    return `直播 / 官方兑换码（${cleaned.replace(/^redeem codes\s*/i, "")}）`;
  }

  // 方块对决限/常驻
  if (/^square up:\s*game of fate/i.test(cleaned)) {
    if (/limited/i.test(cleaned)) return "方块对决·命运博弈（限时奖励）";
    if (/permanent/i.test(cleaned)) return "方块对决·命运博弈（常驻奖励）";
    return "方块对决·命运博弈";
  }

  // 七日签到: Gifts of ...
  if (/^gifts of\s+/i.test(cleaned)) {
    return `版本七日签到（${cleaned}）`;
  }

  // 全息战略: Tactical Hologram: ...
  if ((m = cleaned.match(/^tactical hologram:\s*(.+)$/i))) {
    return `全息战略：${m[1].trim()}`;
  }

  // 踏潮探历 / 呜呜企划 / 深坠异想奇境
  if ((m = cleaned.match(/^beyond the waves:\s*(.+)$/i))) {
    return `踏潮探历：${m[1].trim()}`;
  }
  if ((m = cleaned.match(/^lollo campaign:\s*(.+)$/i))) {
    return `呜呜企划：${m[1].trim()}`;
  }
  if (/^depths of illusive realm/i.test(cleaned)) {
    return `深坠异想奇境（${cleaned}）`;
  }

  // 主线章节: CH 5: Prologue ... / Ch 4: Act V ...
  if (
    (m = cleaned.match(
      /^ch(?:apter)?\s*(\d+)\s*[:：]\s*(prologue|act\s*[ivx\d]+)\s*[:：-]?\s*(.*)$/i
    ))
  ) {
    const ch = m[1];
    const part = m[2].toLowerCase().startsWith("pro")
      ? "序幕"
      : m[2].replace(/^act\s*/i, "第") + "幕";
    const sub = m[3].trim();
    return sub ? `潮汐任务 第${ch}章·${part}（${sub}）` : `潮汐任务 第${ch}章·${part}`;
  }

  // 异常补偿: [Compensation] ...
  if ((m = cleaned.match(/^\[compensation\]\s*(.+)$/i))) {
    return `问题补偿（${m[1].trim()}）`;
  }

  // 问卷: ... Survey
  if (/survey$/i.test(cleaned)) {
    return `版本调查问卷（${cleaned}）`;
  }

  // 网页活动 / 限时与常驻后缀汉化
  return cleaned
    .replace(/\s*-?\s*\[limited time rewards\]/i, "（限时奖励）")
    .replace(/\s*-?\s*\[permanent rewards\]/i, "（常驻奖励）")
    .replace(/\s*-\s*web event$/i, "（网页活动）")
    .replace(/\s*-\s*area exploration event$/i, "（区域探索活动）")
    .replace(/\s*-\s*photo collection event$/i, "（留影收集活动）")
    .replace(/:\s*limited-time login event$/i, "（限时签到）");
}

function translateNote(rawNote) {
  const s = String(rawNote || "").replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (/^60 per day\.?$/i.test(s) || /^resets daily\.?$/i.test(s)) return "每日 60 星声";
  if (/^resets weekly\.?$/i.test(s)) return "每周刷新";
  if (/^resets every four weeks\.?$/i.test(s)) return "每 28 天刷新";
  if (/^resets every two weeks\.?$/i.test(s)) return "每 14 天刷新";
  if (/160 per week/i.test(s)) {
    return /last day/i.test(s)
      ? "每周 160 星声（版本最后一天刷新末期）"
      : "每周 160 星声";
  }
  if (/each reset grants 800/i.test(s)) {
    return /last day/i.test(s)
      ? "每期满星 800 星声（版本最后一天刷新末期）"
      : "每期满星 800 星声";
  }
  if (/resets every version/i.test(s)) return "每版本重置一次";
  if (/90\/daily \+ 300/i.test(s)) return "每日 90 星声 + 购买返还 300 月相折算（合 100 星声/天）";
  return s;
}

function cellStr(row, idx) {
  if (idx < 0) return "";
  const c = row?.c?.[idx];
  if (!c || c.v === null || c.v === undefined) return "";
  return String(c.v).trim();
}

function cellNumRaw(row, idx) {
  if (idx < 0) return 0;
  const c = row?.c?.[idx];
  if (!c || c.v === null || c.v === undefined || c.v === "") return 0;
  const n = Number(c.v);
  return Number.isFinite(n) ? n : 0;
}

function cellNum(row, idx) {
  return Math.round(cellNumRaw(row, idx));
}

function parseVersionHeaderDate(raw) {
  // 兼容 "(22/12/2026)"、"(30/4/2026)" 与 "(22.05.2024)"
  const m = String(raw || "").match(/\((\d{1,2})[./](\d{1,2})[./](\d{4})\)/);
  if (!m) return "";
  const dd = m[1].padStart(2, "0");
  const mm = m[2].padStart(2, "0");
  const yyyy = m[3];
  return `${yyyy}-${mm}-${dd}`;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function computeBundleTotals(astrites, radiant, forging, lustrous) {
  const limited_char_pulls = round1(astrites / 160 + radiant);
  const limited_total_pulls = round1(astrites / 160 + radiant + forging);
  return {
    astrites,
    radiant_tide: radiant,
    forging_tide: forging,
    lustrous_tide: lustrous,
    limited_char_pulls,
    limited_total_pulls,
  };
}

function compareSemverDesc(a, b) {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function fetchText(url) {
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
    signal: AbortSignal.timeout(25000),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${url}`);
  }
  return resp.text();
}

async function discoverVersionTabs() {
  const html = await fetchText(HTMLVIEW_URL);
  const tabs = [];
  const re = /items\.push\(\{name:\s*"([^"]+)",\s*pageUrl:\s*"[^"]*",\s*gid:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const rawName = m[1].replace(/\\x26/g, "&").trim();
    const gid = m[2].trim();
    const vm = rawName.match(/^(\d+\.\d+)(?:\s*(WIP))?$/i);
    if (vm) {
      tabs.push({
        tabName: rawName,
        versionCode: vm[1],
        isWip: Boolean(vm[2]),
        gid,
      });
    }
  }
  tabs.sort((a, b) => compareSemverDesc(a.versionCode, b.versionCode));
  return tabs;
}

const CATEGORY_DEFS = [
  { key: "recurring", header: "recurring sources", title: "常规周期收入", is_permanent: false },
  { key: "events", header: "version events", title: "版本限时活动", is_permanent: false },
  { key: "permanent", header: "permanent content", title: "新增常驻与探索", is_permanent: true },
  { key: "mail", header: "mailbox/miscellaneous", title: "邮件补偿与杂项", is_permanent: false },
];

function matchCategoryHeader(nameLower) {
  for (const def of CATEGORY_DEFS) {
    if (nameLower === def.header) return def.key;
  }
  return null;
}

/**
 * 探测旧版（1.0~3.3）与新版（3.4+）的公共元信息：发布日期、版本总天数、Notes 列下标
 */
function detectSheetMeta(cols, rows) {
  let releaseDate = "";
  let totalDays = 0;
  let notesColIdx = -1;

  for (let r = 0; r < Math.min(4, rows.length); r++) {
    const c = rows[r]?.c || [];
    const v0 = cellStr(rows[r], 0);
    if (!releaseDate && /^version\s+/i.test(v0)) {
      releaseDate = parseVersionHeaderDate(v0);
    }
    for (let k = 0; k < c.length; k++) {
      const txt = cellStr(rows[r], k);
      const lower = txt.toLowerCase();
      if (lower === "notes" && notesColIdx < 0) {
        notesColIdx = k;
      }
      if (!totalDays && lower.includes("version length")) {
        const nextNum = cellNum(rows[r], k + 1);
        if (nextNum > 0) totalDays = nextNum;
      }
    }
  }

  if (!totalDays) {
    for (let k = 0; k < cols.length; k++) {
      if (String(cols[k]?.label || "").toLowerCase().includes("version length")) {
        const n = cellNum(rows[0], k);
        if (n > 0) {
          totalDays = n;
          break;
        }
      }
    }
  }

  return {
    releaseDate,
    totalDays: totalDays || 42,
    notesColIdx,
  };
}

/**
 * 修正旧模板（1.0~3.3）中 Recurring Sources 填写单日/单期值的问题，
 * 使各明细行之和精确对齐官方社区表格的 Recurring Sources 汇总值。
 */
function normalizeLegacyRecurringItems(items, recurringHeaderAstrites, totalDays) {
  const headerTotal = Math.round(recurringHeaderAstrites);
  if (headerTotal <= 0) return items;

  const rawSum = items.reduce((s, it) => s + it.astrites, 0);
  if (Math.abs(headerTotal - rawSum) <= 5) {
    return items;
  }

  // 1. 每日活跃：单日 60 -> 60 * totalDays
  for (const it of items) {
    if (it.raw_name.toLowerCase() === "daily activity" && it.astrites > 0 && it.astrites <= 120) {
      const unit = it.astrites;
      it.astrites = unit * totalDays;
      it.note = `每日 ${unit} 星声 × ${totalDays} 天`;
    }
  }

  let diff = headerTotal - items.reduce((s, it) => s + it.astrites, 0);
  if (Math.abs(diff) <= 5) return items;

  // 2. 周常千道门扉：单周 160 -> 160 * (days / 7)
  const weeklyItem = items.find((it) => {
    const l = it.raw_name.toLowerCase();
    return (
      (l === "weekly activity" || l === "fantasies of the thousand gateways") &&
      it.astrites > 0 &&
      it.astrites <= 200
    );
  });
  if (weeklyItem) {
    const unit = weeklyItem.astrites;
    const expanded = Math.round((unit * totalDays) / 7);
    const exactWeeks = totalDays % 7 === 0 ? `${totalDays / 7} 周` : `按 ${totalDays} 天折算`;
    weeklyItem.astrites = expanded;
    weeklyItem.note = `每周 ${unit} 星声（${exactWeeks}）`;
  }

  diff = headerTotal - items.reduce((s, it) => s + it.astrites, 0);
  if (Math.abs(diff) <= 5) return items;

  // 3. 高难周期（逆境深塔 / 冥歌海墟）：旧表在 1.0~2.7 按版本天数比例折算
  const towerItem = items.find((it) => it.raw_name.toLowerCase() === "tower of adversity");
  const whiwaItem = items.find((it) => it.raw_name.toLowerCase().startsWith("whimpering wastes"));

  if (towerItem && !whiwaItem) {
    // 1.0~2.0：仅深塔（每 14 天一期）
    const unit = towerItem.astrites;
    towerItem.astrites += diff;
    towerItem.note = `单期 ${unit} 星声（按 ${totalDays} 天折算）`;
  } else if (towerItem && whiwaItem) {
    const tUnit = towerItem.astrites;
    const wUnit = whiwaItem.astrites;
    // 判断哪几项在表中是单期值（<= 800）需要按 days/28 展开
    const tIsUnit = tUnit > 0 && tUnit <= 800;
    const wIsUnit = wUnit > 0 && wUnit <= 800;
    if (tIsUnit && wIsUnit) {
      const tExp = Math.round((tUnit * totalDays) / 28);
      const wExp = Math.round((wUnit * totalDays) / 28);
      towerItem.astrites = tExp;
      whiwaItem.astrites = wExp;
      towerItem.note = `每期满星 ${tUnit} 星声（按 ${totalDays} 天折算）`;
      whiwaItem.note = `每期满星 ${wUnit} 星声（按 ${totalDays} 天折算）`;
    } else if (tIsUnit) {
      towerItem.astrites += diff;
      towerItem.note = `每期满星 ${tUnit} 星声（按 ${totalDays} 天折算）`;
    } else if (wIsUnit) {
      whiwaItem.astrites += diff;
      whiwaItem.note = `每期满星 ${wUnit} 星声（按 ${totalDays} 天折算）`;
    }
  }

  // 4. 吸收小数点折算产生的 ±1~2 舍入误差，确保分组之和与原表完全一致
  const finalDiff = headerTotal - items.reduce((s, it) => s + it.astrites, 0);
  if (finalDiff !== 0 && Math.abs(finalDiff) <= 10) {
    const anchor = towerItem || whiwaItem || weeklyItem || items[0];
    if (anchor) {
      anchor.astrites += finalDiff;
    }
  }

  return items;
}

async function fetchAndParseVersionTab(tab) {
  const gvizUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=${tab.gid}`;
  const raw = await fetchText(gvizUrl);
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error(`无法解析 GViz JSON (${tab.tabName})`);
  }
  const json = JSON.parse(raw.slice(start, end + 1));
  const table = json.table || {};
  const cols = table.cols || [];
  const rows = table.rows || [];

  const titleEn = String(cols[0]?.label || "").trim();
  const titleZh = VERSION_TITLE_ZH_MAP.get(tab.versionCode) || "";
  const { releaseDate, totalDays, notesColIdx } = detectSheetMeta(cols, rows);

  const bucketItems = {
    events: [],
    permanent: [],
    mail: [],
    recurring: [],
  };
  const excludedGlobalOnly = [];

  let currentCat = null;
  let reachedF2pTotal = false;
  let recurringHeaderAstrites = 0;
  let sheetTotalF2pAstrites = 0;
  let sheetTotalPaidAstrites = 0;

  let paidPodcast = { astrites: 680, radiant: 5, forging: 0, lustrous: 2, note: "每版本重置一次" };
  let luniteSub = {
    astrites: totalDays * 100,
    radiant: 0,
    forging: 0,
    lustrous: 0,
    note: "每日 90 星声 + 购买返还 300 月相折算（合 100 星声/天）",
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const nameRaw = cellStr(row, 0).replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
    if (!nameRaw) continue;
    const lower = nameRaw.toLowerCase();

    if (lower.startsWith("summary of pulls")) {
      break;
    }

    if (lower === "total paid") {
      sheetTotalPaidAstrites = cellNum(row, 1);
      break;
    }

    if (lower === "total f2p") {
      sheetTotalF2pAstrites = cellNum(row, 1);
      reachedF2pTotal = true;
      currentCat = null;
      continue;
    }

    const astrites = cellNum(row, 1);
    const radiant = cellNum(row, 2);
    const forging = cellNum(row, 3);
    const lustrous = cellNum(row, 4);
    const noteRaw = notesColIdx >= 0 ? cellStr(row, notesColIdx) : "";

    if (reachedF2pTotal) {
      if (lower.includes("paid pioneer podcast")) {
        paidPodcast = {
          astrites,
          radiant,
          forging,
          lustrous,
          note: translateNote(noteRaw) || "每版本重置一次",
        };
      } else if (lower.includes("lunite subscription")) {
        luniteSub = {
          astrites,
          radiant,
          forging,
          lustrous,
          note: translateNote(noteRaw),
        };
      }
      continue;
    }

    const catKey = matchCategoryHeader(lower);
    if (catKey) {
      currentCat = catKey;
      if (catKey === "recurring") {
        recurringHeaderAstrites = cellNumRaw(row, 1);
      }
      continue;
    }

    if (!currentCat) continue;

    // 跳过全 0 占位行
    if (astrites === 0 && radiant === 0 && forging === 0 && lustrous === 0) {
      continue;
    }

    if (isGlobalOnlyItem(nameRaw)) {
      excludedGlobalOnly.push({
        name: nameRaw,
        astrites,
        radiant_tide: radiant,
        forging_tide: forging,
        lustrous_tide: lustrous,
      });
      continue;
    }

    bucketItems[currentCat].push({
      name: translateItemName(nameRaw),
      raw_name: nameRaw,
      astrites,
      radiant_tide: radiant,
      forging_tide: forging,
      lustrous_tide: lustrous,
      note: translateNote(noteRaw),
    });
  }

  // 修正旧模板（1.0~3.3）的常规周期单日/单期值
  bucketItems.recurring = normalizeLegacyRecurringItems(
    bucketItems.recurring,
    recurringHeaderAstrites,
    totalDays
  );

  // 修正旧模板（1.0~3.3）的小月卡单日值（90 -> 90 * totalDays，并与 Total Paid - Total F2P - Paid BP 核验）
  if (luniteSub.astrites > 0 && luniteSub.astrites <= 150) {
    const unit = luniteSub.astrites;
    const derived =
      sheetTotalPaidAstrites > sheetTotalF2pAstrites + paidPodcast.astrites
        ? sheetTotalPaidAstrites - sheetTotalF2pAstrites - paidPodcast.astrites
        : unit * totalDays;
    luniteSub.astrites = derived;
    luniteSub.note = `每日 ${unit} 星声 × ${totalDays} 天（不含购买返还 300 月相）`;
  } else if (!luniteSub.note) {
    luniteSub.note = "每日 90 星声 + 购买返还 300 月相折算（合 100 星声/天）";
  }

  const categories = CATEGORY_DEFS.map((def) => {
    const items = bucketItems[def.key];
    let a = 0;
    let r = 0;
    let f = 0;
    let l = 0;
    for (const it of items) {
      a += it.astrites;
      r += it.radiant_tide;
      f += it.forging_tide;
      l += it.lustrous_tide;
    }
    return {
      key: def.key,
      title: def.title,
      is_permanent: def.is_permanent,
      ...computeBundleTotals(a, r, f, l),
      items,
    };
  });

  const sumCats = (list) =>
    list.reduce(
      (acc, c) => ({
        a: acc.a + c.astrites,
        r: acc.r + c.radiant_tide,
        f: acc.f + c.forging_tide,
        l: acc.l + c.lustrous_tide,
      }),
      { a: 0, r: 0, f: 0, l: 0 }
    );

  const f2pAll = sumCats(categories);
  const f2pNoPerm = sumCats(categories.filter((c) => !c.is_permanent));

  const monthlyAll = {
    a: f2pAll.a + luniteSub.astrites,
    r: f2pAll.r + luniteSub.radiant,
    f: f2pAll.f + luniteSub.forging,
    l: f2pAll.l + luniteSub.lustrous,
  };
  const monthlyBpAll = {
    a: monthlyAll.a + paidPodcast.astrites,
    r: monthlyAll.r + paidPodcast.radiant,
    f: monthlyAll.f + paidPodcast.forging,
    l: monthlyAll.l + paidPodcast.lustrous,
  };

  const monthlyNoPerm = {
    a: f2pNoPerm.a + luniteSub.astrites,
    r: f2pNoPerm.r + luniteSub.radiant,
    f: f2pNoPerm.f + luniteSub.forging,
    l: f2pNoPerm.l + luniteSub.lustrous,
  };
  const monthlyBpNoPerm = {
    a: monthlyNoPerm.a + paidPodcast.astrites,
    r: monthlyNoPerm.r + paidPodcast.radiant,
    f: monthlyNoPerm.f + paidPodcast.forging,
    l: monthlyNoPerm.l + paidPodcast.lustrous,
  };

  return {
    version_code: tab.versionCode,
    tab_name: tab.tabName,
    title_zh: titleZh,
    title_en: titleEn,
    release_date: releaseDate,
    total_days: totalDays,
    is_wip: tab.isWip,
    categories,
    paid_addons: {
      lunite_subscription: {
        name: "月相观测卡（小月卡）",
        ...computeBundleTotals(
          luniteSub.astrites,
          luniteSub.radiant,
          luniteSub.forging,
          luniteSub.lustrous
        ),
        note: luniteSub.note,
      },
      pioneer_podcast: {
        name: "先约电台（大月卡）",
        ...computeBundleTotals(
          paidPodcast.astrites,
          paidPodcast.radiant,
          paidPodcast.forging,
          paidPodcast.lustrous
        ),
        note: paidPodcast.note,
      },
    },
    totals: {
      f2p: computeBundleTotals(f2pAll.a, f2pAll.r, f2pAll.f, f2pAll.l),
      monthly: computeBundleTotals(monthlyAll.a, monthlyAll.r, monthlyAll.f, monthlyAll.l),
      monthly_bp: computeBundleTotals(
        monthlyBpAll.a,
        monthlyBpAll.r,
        monthlyBpAll.f,
        monthlyBpAll.l
      ),
      f2p_without_permanent: computeBundleTotals(
        f2pNoPerm.a,
        f2pNoPerm.r,
        f2pNoPerm.f,
        f2pNoPerm.l
      ),
      monthly_without_permanent: computeBundleTotals(
        monthlyNoPerm.a,
        monthlyNoPerm.r,
        monthlyNoPerm.f,
        monthlyNoPerm.l
      ),
      monthly_bp_without_permanent: computeBundleTotals(
        monthlyBpNoPerm.a,
        monthlyBpNoPerm.r,
        monthlyBpNoPerm.f,
        monthlyBpNoPerm.l
      ),
    },
    excluded_global_only: excludedGlobalOnly,
  };
}

async function main() {
  const tabs = await discoverVersionTabs();
  if (tabs.length === 0) {
    throw new Error("未在 Wuthering Waves Bookkeeping 中发现有效版本 Tab");
  }
  const versions = [];
  const CONCURRENCY = 4;
  for (let i = 0; i < tabs.length; i += CONCURRENCY) {
    const batch = tabs.slice(i, i + CONCURRENCY);
    const parsedBatch = await Promise.all(batch.map((tab) => fetchAndParseVersionTab(tab)));
    for (const parsed of parsedBatch) {
      versions.push(parsed);
      console.log(
        `[OK] v${parsed.version_code} (${parsed.release_date || "----"} · ${parsed.total_days}天) · 0氪=${parsed.totals.f2p.limited_char_pulls}抽 · 小月卡=${parsed.totals.monthly.limited_char_pulls}抽 · 大小月卡=${parsed.totals.monthly_bp.limited_char_pulls}抽 (+${parsed.totals.f2p.forging_tide}武/+${parsed.totals.f2p.lustrous_tide}常驻)`
      );
    }
  }

  let syncedAt = new Date().toISOString();
  try {
    const existingRaw = await readFile(OUTPUT_PATH, "utf8");
    const existing = JSON.parse(existingRaw);
    if (
      existing &&
      existing.schema_version === 1 &&
      JSON.stringify(existing.versions) === JSON.stringify(versions)
    ) {
      syncedAt = existing.synced_at || syncedAt;
      console.log("Versions data unchanged, keeping existing synced_at.");
    }
  } catch {
    // 首次生成或旧文件不存在
  }

  const payload = {
    schema_version: 1,
    source_name: "Wuthering Waves Bookkeeping",
    source_url: SHEET_PUBLIC_URL,
    synced_at: syncedAt,
    latest_version: versions[0].version_code,
    versions,
  };

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Saved ${OUTPUT_PATH} (${versions.length} versions).`);
}

main().catch((err) => {
  console.error("[sync-wuwa-resources] failed:", err);
  process.exit(1);
});
