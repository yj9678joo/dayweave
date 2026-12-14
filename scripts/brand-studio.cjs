const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const HTML_PATH = path.join(ROOT, "docs", "brand", "brand-studio.html");
const THEME_PATH = path.join(ROOT, "docs", "brand", "brand-theme.json");
const SVG_PATH = path.join(ROOT, "docs", "brand", "selected-icon.svg");
const UI_PATH = path.join(ROOT, "mobile", "src", "ui.tsx");
const ICON_PATH = path.join(ROOT, "mobile", "assets", "icon.png");

const KEYS = ["ink", "muted", "accent", "line", "paper", "pale"];
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function readCurrentColors() {
  const src = fs.readFileSync(UI_PATH, "utf8");
  const block = src.match(/export const c = \{([\s\S]*?)\};/);
  const colors = {};
  if (block) {
    for (const key of KEYS) {
      const m = block[1].match(new RegExp(key + ':\\s*"(#[0-9a-fA-F]{6})"'));
      if (m) colors[key] = m[1].toLowerCase();
    }
  }
  return colors;
}

function applyBrandColors(payload) {
  const colors = payload?.colors;
  if (!colors || typeof colors !== "object") {
    throw new Error("colors 객체가 필요합니다.");
  }
  const normalized = {};
  for (const key of KEYS) {
    const val = String(colors[key] || "").trim().toLowerCase();
    if (!HEX_RE.test(val)) {
      throw new Error(`유효하지 않은 HEX 색상입니다: ${key}=${val}`);
    }
    normalized[key] = val;
  }

  const src = fs.readFileSync(UI_PATH, "utf8");
  const replacement = [
    "export const c = {",
    `  ink: "${normalized.ink}",`,
    `  muted: "${normalized.muted}",`,
    `  accent: "${normalized.accent}",`,
    `  line: "${normalized.line}",`,
    `  paper: "${normalized.paper}",`,
    `  pale: "${normalized.pale}",`,
    "};",
  ].join("\n");

  if (!/export const c = \{[\s\S]*?\};/.test(src)) {
    throw new Error("mobile/src/ui.tsx에서 export const c 블록을 찾을 수 없습니다.");
  }

  fs.writeFileSync(UI_PATH, src.replace(/export const c = \{[\s\S]*?\};/, replacement), "utf8");
  fs.writeFileSync(
    THEME_PATH,
    JSON.stringify(
      {
        colors: normalized,
        iconId: payload.iconId || "cal-weave",
        inverted: Boolean(payload.inverted),
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  return normalized;
}

function applyIcon(payload) {
  const dataUrl = String(payload?.pngDataUrl || "");
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("유효한 PNG 데이터가 필요합니다.");
  const buf = Buffer.from(match[1], "base64");
  if (buf.length < 1000) throw new Error("PNG 파일 크기가 너무 작습니다.");
  fs.writeFileSync(ICON_PATH, buf);
  if (typeof payload.svg === "string" && payload.svg.includes("<svg")) {
    fs.writeFileSync(SVG_PATH, payload.svg.trim() + "\n", "utf8");
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error("요청 본문이 너무 큽니다."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch {
        reject(new Error("JSON 파싱 오류"));
      }
    });
    req.on("error", reject);
  });
}

// CLI mode: node scripts/brand-studio.cjs --apply path/to/brand-theme.json
if (process.argv[2] === "--apply" && process.argv[3]) {
  const data = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  const applied = applyBrandColors(data);
  console.log("브랜드 컬러 적용 완료:", applied);
  process.exit(0);
}

const PORT = Number(process.env.PORT || 4173);
const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(fs.readFileSync(HTML_PATH, "utf8"));
      return;
    }
    if (req.method === "GET" && req.url === "/api/brand") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ colors: readCurrentColors() }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/apply-brand") {
      const body = await readJsonBody(req);
      const colors = applyBrandColors(body);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, colors }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/apply-icon") {
      const body = await readJsonBody(req);
      applyIcon(body);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(err instanceof Error ? err.message : String(err));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`DayWeave Brand Studio running at http://localhost:${PORT}`);
});
