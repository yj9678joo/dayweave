import { Platform } from "react-native";
import * as N from "expo-notifications";
import { offset, occurs, ymd, type Item } from "./domain";
let chain = Promise.resolve();
export function reminders(items: Item[], owner: string) {
  if (Platform.OS !== "ios") return Promise.resolve();
  const job = async () => {
    const desired: { id: string; title: string; at: number }[] = [];
    const today = ymd(new Date());
    for (const item of items.filter((i) => i.body.remind)) {
      const e = item.body;
      let date = e.date > today ? e.date : today;
      for (
        let n = 0;
        n < 365 &&
        desired.filter((d) => d.id.startsWith(item.id + "/")).length < 60;
        n++, date = offset(date, 1)
      ) {
        if (occurs(e, date)) {
          const at = new Date(
            date + "T" + (e.start || "09:00") + ":00",
          ).getTime();
          if (at > Date.now())
            desired.push({ id: item.id + "/" + date, title: e.title, at });
        }
        if (e.repeat === "none") break;
      }
    }
    const upcoming = desired.sort((a, b) => a.at - b.at).slice(0, 60);
    const old = await N.getAllScheduledNotificationsAsync();
    const keep = new Set<string>();
    for (const notice of old) {
      const d = notice.content.data;
      if (d?.app !== "dayweave") continue;
      if (
        d.owner === owner &&
        upcoming.some(
          (n) =>
            n.id === d.key && n.at === d.at && n.title === notice.content.title,
        )
      )
        keep.add(String(d.key));
      else await N.cancelScheduledNotificationAsync(notice.identifier);
    }
    if (!upcoming.length || !(await N.getPermissionsAsync()).granted) return;
    for (const n of upcoming)
      if (!keep.has(n.id))
        await N.scheduleNotificationAsync({
          content: {
            title: n.title,
            data: { app: "dayweave", owner, key: n.id, at: n.at },
          },
          trigger: {
            type: N.SchedulableTriggerInputTypes.DATE,
            date: new Date(n.at),
          },
        });
  };
  chain = chain.catch(() => {}).then(job);
  return chain;
}
