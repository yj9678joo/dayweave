import { context, endpoint } from "../_shared/auth.ts";
type Word = {
  description: string;
  boundingPoly: { vertices: { x?: number; y?: number }[] };
};
export function parseWords(header: Word[], row: Word[], days: number) {
  const cells = (words: Word[]) =>
    words.map((w) => {
      const v = w.boundingPoly.vertices;
      return {
        text: w.description,
        x: v.reduce((s, p) => s + (p.x ?? 0), 0) / v.length,
        y: v.reduce((s, p) => s + (p.y ?? 0), 0) / v.length,
        height:
          Math.max(...v.map((p) => p.y ?? 0)) -
          Math.min(...v.map((p) => p.y ?? 0)),
      };
    });
  const headers = Array.from({ length: days }, (_, i) =>
    cells(header).find(
      (c) => c.text === String(i + 1) || c.text === String(i + 1) + "일",
    ),
  );
  if (headers.some((h) => !h))
    throw new Response("날짜 머리글을 모두 찾지 못했습니다.", { status: 422 });
  const columns = headers.map((h) => h!);
  if (columns.some((h, i) => i > 0 && h.x <= columns[i - 1].x))
    throw new Response("날짜 순서를 확인하세요.", { status: 422 });
  const below = cells(row);
  if (!below.length)
    throw new Response("근무 행이 비어 있습니다.", { status: 422 });
  if (
    Math.max(...below.map((c) => c.y)) - Math.min(...below.map((c) => c.y)) >
    Math.max(...below.map((c) => c.height))
  )
    throw new Response("한 사람의 근무 행만 선택해 주세요.", { status: 422 });
  const values = Array<string>(days).fill("");
  for (const c of below) {
    const col = columns.reduce(
      (best, h, i) =>
        Math.abs(c.x - h.x) < Math.abs(c.x - columns[best].x) ? i : best,
      0,
    );
    const spacing =
      (columns[Math.min(col + 1, days - 1)].x -
        columns[Math.max(col - 1, 0)].x) /
      (col === 0 || col === days - 1 ? 1 : 2);
    if (Math.abs(columns[col].x - c.x) > spacing / 2) continue;
    values[col] += c.text;
  }
  return values;
}
endpoint(async (req) => {
  const { db } = await context(req);
  const { images, days } = await req.json();
  if (
    !Array.isArray(images) ||
    images.length !== 2 ||
    images.some((i) => typeof i !== "string" || !i.length) ||
    images.join("").length > 5500000 ||
    !Number.isInteger(days) ||
    days < 28 ||
    days > 31
  )
    return new Response("잘못된 이미지 또는 대상 월", { status: 400 });
  const key = Deno.env.get("GOOGLE_VISION_API_KEY");
  if (!key) return new Response("OCR 준비 중", { status: 503 });
  const usage = await db.rpc("reserve_ocr");
  if (usage.error) throw usage.error;
  if (!usage.data)
    return new Response("이번 달 사용 한도에 도달했습니다.", { status: 429 });
  const r = await fetch("https://vision.googleapis.com/v1/images:annotate", {
    method: "POST",
    headers: { "X-Goog-Api-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: images.map((content) => ({
        image: { content },
        features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
      })),
    }),
  });
  if (!r.ok) throw Error();
  const results = (await r.json()).responses;
  if (
    results?.length !== 2 ||
    results.some((r: { error?: unknown }) => r.error)
  )
    throw Error();
  return Response.json({
    values: parseWords(
      (results[0].textAnnotations ?? []).slice(1),
      (results[1].textAnnotations ?? []).slice(1),
      days,
    ),
  });
});
