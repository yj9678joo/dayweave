export function csvRow(line: string) {
  const values: string[] = [];
  let value = "",
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      values.push(value.trim());
      value = "";
    } else value += char;
  }
  if (quoted) throw Error("줄바꿈이 포함된 셀을 읽을 수 없습니다.");
  values.push(value.trim());
  return values;
}
export function rowForMonth(header: string[], row: string[], length: number) {
  const out = Array<string>(length).fill(""),
    days = new Set<number>();
  header.forEach((raw, i) => {
    const m = /^(\d{1,2})일?$/.exec(raw);
    if (!m) return;
    const d = Number(m[1]);
    if (d < 1 || d > length || days.has(d))
      throw Error("날짜 열을 확인하세요.");
    days.add(d);
    out[d - 1] = row[i] ?? "";
  });
  if (days.size !== length)
    throw Error("1일부터 말일까지의 날짜 머리글이 필요합니다.");
  return out;
}
