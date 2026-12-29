const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const ts = require("typescript");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dayweave-test-"));
const handles = [];
process.on("exit", () => {
  for (const db of handles) db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
// Exercise the production store with the same SQLite statements, including real disk reopen.
require.extensions[".ts"] = (m, p) =>
  m._compile(
    ts.transpileModule(fs.readFileSync(p, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText,
    p,
  );
const normal = Module._load;
Module._load = function (name, ...args) {
  if (name === "expo-crypto") return { randomUUID };
  if (name === "react-native") return { Platform: { OS: "web" } };
  if (name === "expo-secure-store")
    return {
      getItemAsync: async () => null,
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    };
  if (name === "expo-sqlite")
    return {
      openDatabaseSync(name) {
        const db = new DatabaseSync(path.join(dir, name));
        handles.push(db);
        return {
          execSync: (q) => db.exec(q),
          runSync: (q, ...a) => db.prepare(q).run(...a),
          getAllSync: (q, ...a) => db.prepare(q).all(...a),
          getFirstSync: (q, ...a) => db.prepare(q).get(...a),
          withTransactionSync(fn) {
            db.exec("begin");
            try {
              fn();
              db.exec("commit");
            } catch (e) {
              db.exec("rollback");
              throw e;
            }
          },
        };
      },
    };
  return normal.call(this, name, ...args);
};
const { CalendarStore } = require("../src/features/sync/store.ts");
const { CalendarStore: WebCalendarStore } = require("../src/features/sync/store.web.ts");
const {
  dates,
  fresh,
  isSpanActiveOn,
  occurs,
  visibleOn,
  rosterChanges,
} = require("../src/shared/domain.ts");
const { csvRow, rowForMonth } = require("../src/features/roster/rosterRows.ts");
const {
  buildCalendarGridDays,
  formatKoreanLunar,
  formatSharedTime,
} = require("../src/features/calendar/lunar.ts");
const { summarizeFilters } = require("../src/features/calendar/calendarFilters.ts");
Module._load = normal;
const shift = {
  ...fresh("2028-02-29", "shift"),
  title: "N",
  start: "22:00",
  end: "07:00",
};
test("leap day overnight, weekly and monthly boundaries", () => {
  assert.equal(dates("2028-02").length, 29);
  assert.ok(visibleOn(shift, "2028-03-01"));
  assert.ok(occurs({ ...shift, repeat: "weekly" }, "2028-03-07"));
  assert.equal(
    occurs({ date: "2028-01-31", repeat: "monthly" }, "2028-02-29"),
    false,
  );
});
test("CSV blank columns and imports preserve unrelated entries", () => {
  assert.deepEqual(csvRow('"A,B",N,,OFF'), ["A,B", "N", "", "OFF"]);
  assert.deepEqual(
    rowForMonth(["이름", "1", "2", "3"], ["나", "N", "", "OFF"], 3),
    ["N", "", "OFF"],
  );
  const code = { id: "rule", body: { ...shift, kind: "code" } };
  const rows = rosterChanges(
    "2028-02",
    ["N"],
    [code, { id: "unrelated", body: shift }],
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(
    rosterChanges(
      "2028-02",
      ["N"],
      [code, { id: "added", body: rows[0].body }],
    ),
    [],
  );
});
function server() {
  const records = new Map(),
    receipts = new Map();
  return {
    records,
    receipts,
    lose: false,
    async rpc(_, p) {
      if (receipts.has(p.mutation_id))
        return { data: receipts.get(p.mutation_id) };
      const prev = records.get(p.entry_id);
      const rev = prev?.revision ?? 0;
      if (rev !== p.base_revision)
        return { data: { conflict: true, revision: rev, body: prev.body } };
      const data = { revision: rev + 1 };
      records.set(p.entry_id, { id: p.entry_id, body: p.payload, ...data });
      receipts.set(p.mutation_id, data);
      if (this.lose) {
        this.lose = false;
        throw Error("lost response");
      }
      return { data };
    },
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        order() {
          return this;
        },
        range() {
          return { data: [...records.values()] };
        },
      };
    },
  };
}
test("offline edits survive restart and lost acknowledgement replays once", async () => {
  const owner = randomUUID(),
    id = randomUUID();
  let db = new CalendarStore(owner);
  const api = server();
  db.save([{ id, body: shift }]);
  db.save([{ id, body: { ...shift, title: "수정" } }]);
  db = new CalendarStore(owner);
  api.lose = true;
  await assert.rejects(db.sync(api, () => true));
  assert.equal(db.count(), 2);
  await db.sync(api, () => true);
  assert.equal(db.count(), 0);
  assert.equal(api.records.get(id).revision, 2);
  assert.equal(db.items()[0].body.title, "수정");
  db.save([{ id, body: null }]);
  await db.sync(api, () => true);
  assert.equal(api.records.get(id).body, null);
  assert.equal(new CalendarStore(randomUUID()).items().length, 0);
});
test("batch rolls back all changes and conflict can retain either version", async () => {
  for (const mine of [false, true]) {
    const db = new CalendarStore(randomUUID()),
      id = randomUUID(),
      api = server();
    assert.throws(() =>
      db.save([
        { id, body: shift },
        { id: randomUUID(), body: { ...shift, title: "" } },
      ]),
    );
    assert.equal(db.count(), 0);
    assert.equal(db.items().length, 0);
    db.save([{ id, body: shift }]);
    api.records.set(id, { id, revision: 1, body: { ...shift, title: "서버" } });
    await db.sync(api, () => true);
    assert.equal(db.conflicts().length, 1);
    db.resolve(db.conflicts()[0], mine);
    await db.sync(api, () => true);
    assert.equal(db.items()[0].body.title, mine ? "N" : "서버");
    assert.equal(db.count(), 0);
  }
});
test("Korean lunar conversion (regular & leap months), grid weeks, and web localStorage store", () => {
  assert.equal(formatKoreanLunar("2023-01-22"), "음력 1.1");
  assert.equal(formatKoreanLunar("2023-03-22"), "음력 윤2.1");
  assert.equal(formatKoreanLunar("2025-07-25"), "음력 윤6.1");
  const trip = {
    ...fresh("2026-12-15", "event"),
    endDate: "2026-12-17",
    title: "휴가",
  };
  assert.ok(isSpanActiveOn(trip, "2026-12-15"));
  assert.ok(visibleOn(trip, "2026-12-16"));
  assert.ok(visibleOn(trip, "2026-12-17"));
  assert.equal(visibleOn(trip, "2026-12-18"), false);
  assert.equal(
    summarizeFilters({ 나: true, 너: false, 우리: true }),
    "나 · 우리",
  );
  const grid = buildCalendarGridDays("2026-12");
  assert.equal(grid.weeks.length, 5);
  assert.equal(grid.weeks[0].length, 7);
  assert.equal(formatSharedTime(shift, "2028-02-29"), "22:00 – 다음 날 07:00");
  assert.equal(formatSharedTime(shift, "2028-03-01"), "전날 22:00 – 07:00");

  // Web localStorage store remains functional and isolated
  const prevStorage = global.localStorage;
  const mem = new Map();
  global.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  try {
    const webStore = new WebCalendarStore();
    webStore.save([{ id: "w1", body: shift }]);
    assert.equal(webStore.items().length, 1);
    assert.equal(webStore.items()[0].body.title, "N");
    webStore.save([{ id: "w1", body: null }]);
    assert.equal(webStore.items().length, 0);
  } finally {
    global.localStorage = prevStorage;
  }
});
