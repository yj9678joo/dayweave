import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { dates, occurs, offset, type Entry } from "./domain";

export type FilterKey = "나" | "너" | "우리";
export type FilterState = Record<FilterKey, boolean>;

export const DEFAULT_FILTERS: FilterState = {
  나: true,
  너: true,
  우리: true,
};

function storageKey(owner: string) {
  const safe = owner.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `dayweave.filters.${safe}`;
}

function parseFilters(raw: string | null): FilterState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FilterState>;
    const next: FilterState = {
      나: parsed.나 !== false,
      너: parsed.너 !== false,
      우리: parsed.우리 !== false,
    };
    if (!next.나 && !next.너 && !next.우리) return DEFAULT_FILTERS;
    return next;
  } catch {
    return null;
  }
}

export async function loadSavedFilters(owner: string): Promise<FilterState> {
  const key = storageKey(owner);
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage === "undefined") return DEFAULT_FILTERS;
      return parseFilters(localStorage.getItem(key)) ?? DEFAULT_FILTERS;
    }
    const raw = await SecureStore.getItemAsync(key);
    return parseFilters(raw) ?? DEFAULT_FILTERS;
  } catch {
    return DEFAULT_FILTERS;
  }
}

export async function persistFilters(
  owner: string,
  filters: FilterState,
): Promise<void> {
  const key = storageKey(owner);
  const payload = JSON.stringify(filters);
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(key, payload);
      }
      return;
    }
    await SecureStore.setItemAsync(key, payload);
  } catch {
    // Ignore storage quota or secure enclave errors smoothly
  }
}

export function summarizeFilters(filters: FilterState): string {
  const active = (["나", "너", "우리"] as const).filter((k) => filters[k]);
  if (active.length === 3) return "나 · 너 · 우리";
  return active.join(" · ");
}

// KASI Korean Lunar Calendar Table (1900–2100, KST UTC+9)
// Encoding per year (offset from 1900):
// bits 19..16: leap month (0 = none, 1..12 = leap month number)
// bit 16 (0x10000) when leap month > 0? Wait: standard 20-bit lunar encoding:
// bits 3..0 (0x0000f): leap month (0..12)
// bits 15..4 (0xfff0): month lengths for months 1..12 (1 = 30 days, 0 = 29 days, bit 15 = month 1, bit 4 = month 12)
// bit 16 (0x10000): leap month length (1 = 30 days, 0 = 29 days)
// Base date: 1900-01-31 is Lunar 1900-01-01.
const LUNAR_INFO: readonly number[] = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0,
  0x09ad0, 0x055d2, 0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540,
  0x0d6a0, 0x0ada2, 0x095b0, 0x14977, 0x04970, 0x0a4b0, 0x0b4b5, 0x06a50,
  0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, 0x06566, 0x0d4a0,
  0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2,
  0x0a950, 0x0b557, 0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573,
  0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, 0x0aea6, 0x0ab50, 0x04b60, 0x0aae4,
  0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, 0x096d0, 0x04dd5,
  0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46,
  0x0ab60, 0x09570, 0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58,
  0x05ac0, 0x0ab60, 0x096d5, 0x092e0, 0x0c960, 0x0d954, 0x0d4a0, 0x0da50,
  0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, 0x0a950, 0x0b4a0,
  0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260,
  0x0ea65, 0x0d530, 0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0,
  0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, 0x0b5a0, 0x056d0, 0x055b2, 0x049b0,
  0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, 0x14b63, 0x09370,
  0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06aa0, 0x1a6c4, 0x0aae0,
  0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0,
  0x0a6d0, 0x055d4, 0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50,
  0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, 0x0b273, 0x06930, 0x07337, 0x06aa0,
  0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, 0x0e968, 0x0d520,
  0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520,
];

function leapMonthOf(year: number) {
  return LUNAR_INFO[year - 1900] & 0xf;
}

function leapDaysOf(year: number) {
  if (!leapMonthOf(year)) return 0;
  return LUNAR_INFO[year - 1900] & 0x10000 ? 30 : 29;
}

function monthDaysOf(year: number, month: number) {
  return LUNAR_INFO[year - 1900] & (0x10000 >> month) ? 30 : 29;
}

function lunarYearDays(year: number) {
  let sum = 348;
  const info = LUNAR_INFO[year - 1900];
  for (let i = 0x8000; i > 0x8; i >>= 1) {
    if (info & i) sum += 1;
  }
  return sum + leapDaysOf(year);
}

function formatFromIntlChinese(ymdStr: string): string | null {
  try {
    if (typeof Intl === "undefined" || !Intl.DateTimeFormat) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymdStr);
    if (!m) return null;
    // Anchor at 12:00 UTC and format in Asia/Seoul so host OS timezone never shifts the date.
    const utcNoon = new Date(
      Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0),
    );
    const fmt = new Intl.DateTimeFormat("ko-KR-u-ca-chinese", {
      timeZone: "Asia/Seoul",
      month: "short",
      day: "numeric",
    });
    const parts = fmt.formatToParts(utcNoon);
    const rawMonth = parts.find((p) => p.type === "month")?.value ?? "";
    const rawDay = parts.find((p) => p.type === "day")?.value ?? "";
    if (!rawMonth || !rawDay) return null;

    const isLeap =
      rawMonth.includes("윤") ||
      rawMonth.includes("bis") ||
      rawMonth.includes("閏");
    const monthDigits = rawMonth.replace(/[^0-9]/g, "");
    const dayDigits = rawDay.replace(/[^0-9]/g, "");
    if (!monthDigits || !dayDigits) return null;

    return `음력 ${isLeap ? "윤" : ""}${Number(monthDigits)}.${Number(dayDigits)}`;
  } catch {
    return null;
  }
}

function formatFromLunarTable(ymdStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymdStr);
  if (!match) return "";
  const y = Number(match[1]);
  const mo = Number(match[2]);
  const da = Number(match[3]);

  const targetUtc = Date.UTC(y, mo - 1, da);
  const baseUtc = Date.UTC(1900, 0, 31);
  let offset = Math.round((targetUtc - baseUtc) / 86400000);
  if (offset < 0 || y > 2100) return "";

  let lunarYear = 1900;
  while (lunarYear <= 2100 && offset > 0) {
    const daysInYear = lunarYearDays(lunarYear);
    if (offset < daysInYear) break;
    offset -= daysInYear;
    lunarYear++;
  }
  if (lunarYear > 2100) return "";

  const leap = leapMonthOf(lunarYear);
  let isLeap = false;
  let lunarMonth = 1;

  for (let m = 1; m <= 12; m++) {
    const md = monthDaysOf(lunarYear, m);
    if (offset < md) {
      lunarMonth = m;
      isLeap = false;
      break;
    }
    offset -= md;

    if (leap > 0 && m === leap) {
      const ld = leapDaysOf(lunarYear);
      if (offset < ld) {
        lunarMonth = m;
        isLeap = true;
        break;
      }
      offset -= ld;
    }
  }

  const lunarDay = offset + 1;
  return `음력 ${isLeap ? "윤" : ""}${lunarMonth}.${lunarDay}`;
}

export function formatKoreanLunar(ymdStr: string): string {
  // Use deterministic KST table for 1900-2100, and fall back to Intl Asia/Seoul chinese calendar outside range.
  const tableResult = formatFromLunarTable(ymdStr);
  if (tableResult) return tableResult;
  return formatFromIntlChinese(ymdStr) ?? "";
}

export function buildCalendarGridDays(month: string) {
  const monthDays = dates(month);
  const firstDow = new Date(monthDays[0] + "T12:00:00").getDay();
  const leading = Array.from({ length: firstDow }, (_, i) =>
    offset(monthDays[0], -(firstDow - i)),
  );
  const totalSoFar = leading.length + monthDays.length;
  const trailingCount = (7 - (totalSoFar % 7)) % 7;
  const lastDay = monthDays[monthDays.length - 1];
  const trailing = Array.from({ length: trailingCount }, (_, i) =>
    offset(lastDay, i + 1),
  );
  const all = [...leading, ...monthDays, ...trailing];
  const weeks: { date: string; inMonth: boolean }[][] = [];
  for (let i = 0; i < all.length; i += 7) {
    weeks.push(
      all.slice(i, i + 7).map((d) => ({
        date: d,
        inMonth: d.slice(0, 7) === month,
      })),
    );
  }
  return {
    monthDays,
    weeks,
    rangeStart: all[0],
    rangeEnd: all[all.length - 1],
  };
}

export function formatSharedTime(entry: Entry, day: string) {
  if (!entry.start) return "종일";
  if (!entry.end) return entry.start;
  const overnight = entry.end < entry.start;
  const carried =
    overnight && !occurs(entry, day) && occurs(entry, offset(day, -1));
  if (carried) return `전날 ${entry.start} – ${entry.end}`;
  return `${entry.start} – ${overnight ? "다음 날 " : ""}${entry.end}`;
}
