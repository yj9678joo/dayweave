export type Kind =
  "event" | "shift" | "todo" | "countdown" | "journal" | "code";
export type Entry = {
  kind: Kind;
  date: string;
  endDate?: string;
  title: string;
  location?: string;
  start: string;
  end: string;
  repeat: "none" | "daily" | "weekly" | "monthly";
  visibility: "private" | "busy" | "detail";
  done?: boolean;
  mood?: string;
  intensity?: string;
  remind?: boolean;
  imported?: boolean;
};
export type Item = { id: string; body: Entry };
export const fresh = (date: string, kind: Kind = "event"): Entry => ({
  date,
  kind,
  title: "",
  start: "",
  end: "",
  repeat: "none",
  visibility: "private",
});
export function ymd(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function offset(day: string, days: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + days);
  return ymd(d);
}
export function dates(month: string) {
  const length = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0,
  ).getDate();
  return Array.from(
    { length },
    (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
  );
}
export function occurs(entry: Pick<Entry, "date" | "repeat">, day: string) {
  if (day < entry.date) return false;
  if (day === entry.date || entry.repeat === "daily") return true;
  if (entry.repeat === "monthly") return day.slice(8) === entry.date.slice(8);
  return (
    entry.repeat === "weekly" &&
    (Date.parse(day) - Date.parse(entry.date)) % 604800000 === 0
  );
}
export function isSpanActiveOn(e: Entry, day: string) {
  return (
    e.repeat === "none" &&
    !!e.endDate &&
    e.endDate >= e.date &&
    day >= e.date &&
    day <= e.endDate
  );
}
export function visibleOn(e: Entry, day: string) {
  return (
    e.kind !== "code" &&
    (isSpanActiveOn(e, day) ||
      occurs(e, day) ||
      (!!e.start && !!e.end && e.end < e.start && occurs(e, offset(day, -1))))
  );
}
export function validate(e: Entry) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(e.date) ||
    !dates(e.date.slice(0, 7)).includes(e.date) ||
    +e.date.slice(5, 7) < 1 ||
    +e.date.slice(5, 7) > 12
  )
    throw Error("날짜를 확인해 주세요.");
  if (e.endDate) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(e.endDate) ||
      !dates(e.endDate.slice(0, 7)).includes(e.endDate) ||
      +e.endDate.slice(5, 7) < 1 ||
      +e.endDate.slice(5, 7) > 12 ||
      e.endDate < e.date
    )
      throw Error("종료 날짜를 확인해 주세요.");
  }
  if (!e.title.trim()) throw Error("이름을 입력해 주세요.");
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (
    (e.start || e.end) &&
    (!time.test(e.start) || !time.test(e.end) || e.start === e.end)
  )
    throw Error("시작·종료 시간을 HH:MM으로 입력해 주세요.");
}
export function rosterChanges(month: string, values: string[], items: Item[]) {
  const codes = items.filter((i) => i.body.kind === "code");
  const existing = items.filter(
    (i) => i.body.imported && i.body.date.startsWith(month + "-"),
  );
  return dates(month).flatMap(
    (date, i): { id?: string; body: Entry | null; date: string }[] => {
      const code = (values[i] ?? "").trim();
      const before = existing.find((row) => row.body.date === date);
      if (!code) return before ? [{ id: before.id, body: null, date }] : [];
      const rule = codes.find((row) => row.body.title === code);
      if (!rule)
        throw Error(date + "의 근무 코드 " + code + "를 먼저 등록해 주세요.");
      const body = {
        ...(before?.body ?? fresh(date, "shift")),
        title: code,
        start: rule.body.start,
        end: rule.body.end,
        imported: true,
      };
      if (
        before &&
        before.body.title === code &&
        before.body.start === body.start &&
        before.body.end === body.end
      )
        return [];
      return [{ id: before?.id, body, date }];
    },
  );
}
