import { validate, type Entry, type Item } from "../../shared/domain";

const key = "dayweave.calendar.local";

export class CalendarStore {
  items(): Item[] {
    if (typeof localStorage === "undefined") return [];
    return JSON.parse(localStorage.getItem(key) ?? "[]");
  }

  save(rows: { id?: string; body: Entry | null }[]) {
    const items = new Map(this.items().map((item) => [item.id, item]));
    for (const { id = crypto.randomUUID(), body } of rows) {
      if (body) {
        validate(body);
        items.set(id, { id, body });
      } else {
        items.delete(id);
      }
    }
    localStorage.setItem(key, JSON.stringify([...items.values()]));
  }

  count() {
    return 0;
  }

  conflicts() {
    return [];
  }
}
