import * as SQLite from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { validate, type Entry, type Item } from "./domain";

type Pending = {
  seq: number;
  id: string;
  mutation: string;
  payload: string | null;
};
type Remote = { id: string; revision: number; body: Entry | null };
export type Conflict = {
  id: string;
  local: Entry | null;
  remote: Entry | null;
  revision: number;
};
export async function prepareStore(owner: string) {
  if (!/^[a-z0-9-]+$/i.test(owner)) throw Error("계정 식별 오류");
  await SQLite.openDatabaseAsync("calendar-" + owner + ".db");
}
export class CalendarStore {
  private db: SQLite.SQLiteDatabase;
  private busy = false;
  constructor(readonly owner: string) {
    if (!/^[a-z0-9-]+$/i.test(owner)) throw Error("계정 식별 오류");
    this.db = SQLite.openDatabaseSync("calendar-" + owner + ".db");
    this.db.execSync(`PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY,payload TEXT,rev INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS queue(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL,mutation TEXT UNIQUE NOT NULL,payload TEXT);
   CREATE TABLE IF NOT EXISTS conflicts(id TEXT PRIMARY KEY,payload TEXT,rev INTEGER NOT NULL);`);
  }
  items(): Item[] {
    return this.db
      .getAllSync<{ id: string; payload: string }>(
        "select id,payload from items where payload is not null",
      )
      .map((r) => ({ id: r.id, body: JSON.parse(r.payload) }));
  }
  count() {
    return this.db.getFirstSync<{ n: number }>(
      "select count(*) as n from queue",
    )!.n;
  }
  private enqueue(id: string, body: Entry | null) {
    if (body) validate(body);
    const payload = body ? JSON.stringify(body) : null;
    this.db.runSync(
      "insert into items values(?,?,0) on conflict(id) do update set payload=excluded.payload",
      id,
      payload,
    );
    this.db.runSync(
      "insert into queue(id,mutation,payload) values(?,?,?)",
      id,
      randomUUID(),
      payload,
    );
  }
  save(rows: { id?: string; body: Entry | null }[]) {
    this.db.withTransactionSync(() => {
      for (const row of rows) this.enqueue(row.id ?? randomUUID(), row.body);
    });
  }
  conflicts(): Conflict[] {
    return this.db
      .getAllSync<{
        id: string;
        local: string | null;
        remote: string | null;
        rev: number;
      }>(
        "select c.id,i.payload local,c.payload remote,c.rev from conflicts c join items i using(id)",
      )
      .map((r) => ({
        id: r.id,
        local: r.local ? JSON.parse(r.local) : null,
        remote: r.remote ? JSON.parse(r.remote) : null,
        revision: r.rev,
      }));
  }
  resolve(c: Conflict, mine: boolean) {
    this.db.withTransactionSync(() => {
      this.db.runSync("delete from queue where id=?", c.id);
      this.db.runSync(
        "update items set rev=?,payload=? where id=?",
        c.revision,
        c.remote ? JSON.stringify(c.remote) : null,
        c.id,
      );
      this.db.runSync("delete from conflicts where id=?", c.id);
      if (mine) this.enqueue(c.id, c.local);
    });
  }
  clear() {
    this.db.execSync(
      "BEGIN; DELETE FROM items; DELETE FROM queue; DELETE FROM conflicts; COMMIT;",
    );
  }
  async sync(client: SupabaseClient, active: () => boolean) {
    if (this.busy || !active()) return;
    this.busy = true;
    try {
      while (active()) {
        const row = this.db.getFirstSync<Pending>(
          "select * from queue where id not in (select id from conflicts) order by seq limit 1",
        );
        if (!row) break;
        const rev = this.db.getFirstSync<{ rev: number }>(
          "select rev from items where id=?",
          row.id,
        )!.rev;
        const { data, error } = await client.rpc("apply_entry", {
          expected_owner: this.owner,
          entry_id: row.id,
          mutation_id: row.mutation,
          base_revision: rev,
          payload: row.payload ? JSON.parse(row.payload) : null,
        });
        if (error) throw error;
        if (!active()) return;
        this.db.withTransactionSync(() => {
          if (data.conflict)
            this.db.runSync(
              "insert or replace into conflicts values(?,?,?)",
              row.id,
              data.body ? JSON.stringify(data.body) : null,
              data.revision,
            );
          else {
            this.db.runSync(
              "update items set rev=? where id=?",
              data.revision,
              row.id,
            );
            this.db.runSync("delete from queue where seq=?", row.seq);
          }
        });
      }
      for (let page = 0; active(); page++) {
        const { data, error } = await client
          .from("entries")
          .select("id,body,revision")
          .eq("owner", this.owner)
          .order("id")
          .range(page * 500, page * 500 + 499);
        if (error) throw error;
        if (!active()) return;
        this.db.withTransactionSync(() => {
          for (const r of data as Remote[]) {
            if (!this.db.getFirstSync("select 1 from queue where id=?", r.id))
              this.db.runSync(
                "insert into items values(?,?,?) on conflict(id) do update set payload=excluded.payload,rev=excluded.rev where excluded.rev>=items.rev",
                r.id,
                r.body ? JSON.stringify(r.body) : null,
                r.revision,
              );
          }
        });
        if (data.length < 500) break;
      }
    } finally {
      this.busy = false;
    }
  }
}
