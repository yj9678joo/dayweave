import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import NetInfo from "@react-native-community/netinfo";
import * as Apple from "expo-apple-authentication";
import * as N from "expo-notifications";
import { backend, appleCredential, signIn } from "../backend";
import {
  dates,
  fresh,
  occurs,
  offset,
  visibleOn,
  ymd,
  type Entry,
  type Item,
} from "../domain";
import { CalendarStore, prepareStore } from "../store";
import {
  BottomSheet,
  Btn,
  Page,
  Tag,
  alert,
  c,
  formatKoreanDay,
  role,
  s,
  message,
  type RoleKey,
} from "../ui";
import { Editor } from "../Editor";
import { Pair, usePairMonthData } from "../Pair";
import { Roster } from "../Roster";
import { reminders } from "../reminders";

const KIND_LABEL: Record<Entry["kind"], string> = {
  event: "일정",
  shift: "근무",
  todo: "할 일",
  countdown: "디데이",
  journal: "하루 기록",
  code: "근무 코드",
};

const REPEAT_LABEL: Record<Entry["repeat"], string> = {
  none: "",
  daily: "매일",
  weekly: "매주",
  monthly: "매월",
};

const VISIBILITY_LABEL: Record<Entry["visibility"], string> = {
  private: "비공개",
  busy: "바쁨만 공개",
  detail: "상세 공개",
};

type ChipSwatch = { color: string; text: string; bg: string };

const MY_KIND_SWATCH: Record<Exclude<Entry["kind"], "code">, ChipSwatch> = {
  event: { color: role.나.color, text: role.나.text, bg: role.나.bg },
  shift: { color: c.accent, text: "#3d4794", bg: c.accentSoft },
  todo: { color: "#159aa8", text: "#0f626c", bg: "#e7f6f8" },
  countdown: { color: "#d65d82", text: "#962f50", bg: "#fceef3" },
  journal: { color: "#8a6cd1", text: "#583c99", bg: "#f2effb" },
};

type DayChip = {
  key: string;
  swatch: ChipSwatch;
  label: string;
  done?: boolean;
};

const FAB_MENU_ITEMS: readonly {
  label: string;
  action: "event" | "todo" | "countdown" | "code" | "roster";
}[] = [
  { label: "일정", action: "event" },
  { label: "투두", action: "todo" },
  { label: "디데이", action: "countdown" },
  { label: "근무코드 추가", action: "code" },
  { label: "근무표 첨부", action: "roster" },
];

function formatDisplayTitle(entry: Entry, today: string) {
  let title = entry.title;
  if (entry.kind === "countdown") {
    const diff = (Date.parse(entry.date) - Date.parse(today)) / 86400000;
    title +=
      diff === 0 ? " · D-DAY" : diff > 0 ? " · D-" + diff : " · D+" + -diff;
  } else if (entry.kind === "journal") {
    title =
      [entry.mood, entry.intensity].filter(Boolean).join(" · ") ||
      title ||
      "하루 기록";
  }
  if (entry.done) title = "✓ " + title;
  return title;
}

export default function Home() {
  const [owner, setOwner] = useState<string | null>(backend ? null : "local"),
    [prepared, setPrepared] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    if (!backend) return;
    const { data } = backend.auth.onAuthStateChange((_, session) =>
      setOwner(session?.user.id ?? ""),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (Platform.OS !== "web" || !owner) return;
    let active = true;
    void prepareStore(owner)
      .then(() => {
        if (active) {
          setError("");
          setPrepared(owner);
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [owner]);
  const ready = Platform.OS !== "web" || (!!owner && prepared === owner);
  if (owner && ready) return <Calendar key={owner} owner={owner} />;
  return (
    <Page>
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          paddingHorizontal: 22,
          gap: 18,
        }}
      >
        <View style={{ gap: 8 }}>
          <View style={s.row}>
            <Tag who="나" />
            <Tag who="우리" />
          </View>
          <Text style={{ fontSize: 28, fontWeight: "700", color: c.ink }}>
            데이위브
          </Text>
          <Text style={[s.body, { color: c.muted }]}>
            {owner === null
              ? "계정 확인 중…"
              : owner
                ? "저장소 준비 중…"
                : "내 근무표와 함께할 날을 한눈에 보세요."}
          </Text>
        </View>
        {owner === "" &&
          (Platform.OS === "ios" ? (
            <Apple.AppleAuthenticationButton
              buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={12}
              style={{ height: 48 }}
              onPress={() => signIn().catch((e) => setError(message(e)))}
            />
          ) : (
            <View style={[s.card, { gap: 10 }]}>
              <Text style={s.muted}>
                Apple 로그인은 iOS에서만 지원됩니다. 웹에서는 이 브라우저에
                저장되는 로컬 모드로 달력을 이용할 수 있어요.
              </Text>
              <Btn
                text="로컬 모드로 열기"
                chosen
                onPress={() => setOwner("local")}
              />
            </View>
          ))}
        {!!error && (
          <View style={s.errorBox}>
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}
      </View>
    </Page>
  );
}

function Calendar({ owner }: { owner: string }) {
  const insets = useSafeAreaInsets();
  const store = useMemo(() => new CalendarStore(owner), [owner]),
    alive = useRef(true),
    scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [items, setItems] = useState(() => store.items()),
    [pending, setPending] = useState(() => store.count()),
    [conflicts, setConflicts] = useState(() => store.conflicts());
  const [day, setDay] = useState(() => ymd(new Date())),
    [online, setOnline] = useState(false),
    [tab, setTab] = useState<RoleKey>("나"),
    [status, setStatus] = useState("");
  const [edit, setEdit] = useState<{ id?: string; body: Entry } | null>(null),
    [roster, setRoster] = useState(false),
    [settings, setSettings] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false),
    [fabOpen, setFabOpen] = useState(false),
    [codesOpen, setCodesOpen] = useState(false);

  const today = ymd(new Date());
  const month = day.slice(0, 7);

  const pairMonth = usePairMonthData(
    owner,
    month,
    online,
    tab !== "나",
  );

  const reload = useCallback(() => {
    if (!alive.current) return;
    setItems(store.items());
    setPending(store.count());
    setConflicts(store.conflicts());
  }, [store]);

  const sync = useCallback(async () => {
    if (!backend || owner === "local" || !alive.current) return;
    try {
      await store.sync(backend, () => alive.current);
      if (alive.current) setStatus("");
    } catch (e) {
      if (alive.current) setStatus(message(e));
    } finally {
      reload();
    }
  }, [store, reload, owner]);

  useEffect(() => {
    alive.current = true;
    const off = NetInfo.addEventListener((info) => {
      const up = !!info.isConnected && info.isInternetReachable !== false;
      setOnline(up);
      if (up) void sync();
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync();
    });
    const t = setInterval(() => {
      if (AppState.currentState === "active" && backend) void sync();
    }, 30000);
    return () => {
      alive.current = false;
      off();
      sub.remove();
      clearInterval(t);
    };
  }, [sync]);

  useEffect(() => {
    void reminders(items, owner).catch((e) => {
      if (alive.current) setStatus(message(e));
    });
  }, [items, owner]);

  useEffect(() => {
    if (!fabOpen || Platform.OS !== "web" || typeof window === "undefined")
      return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setFabOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fabOpen]);

  function save(rows: { id?: string; body: Entry | null }[]) {
    store.save(rows);
    reload();
    if (online) void sync();
  }

  function selectDateAndOpen(date: string) {
    setDay(date);
    setEdit(null);
    setRoster(false);
    setFabOpen(false);
    setCodesOpen(false);
    setSheetOpen(true);
  }

  function jumpToDate(date: string) {
    setDay(date);
    setEdit(null);
    setRoster(false);
    setFabOpen(false);
  }

  function move(n: number) {
    const d = new Date(day + "T12:00:00");
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    setDay(ymd(d));
    setEdit(null);
    setRoster(false);
    setFabOpen(false);
    setSheetOpen(false);
  }

  async function exit(remove: boolean) {
    if (!backend) return;
    try {
      if (remove) {
        const { credential } = await appleCredential();
        const { error } = await backend.functions.invoke("delete-account", {
          body: { code: credential.authorizationCode },
        });
        if (error) throw error;
      }
      alive.current = false;
      const { error } = await backend.auth.signOut({ scope: "local" });
      if (error) throw error;
      store.clear();
      await reminders([], "");
    } catch (e) {
      alive.current = true;
      alert("계정", message(e));
    }
  }

  const days = dates(month),
    weekday = new Date(days[0] + "T12:00:00").getDay();
  const totalSlots = weekday + days.length;
  const trailing = (7 - (totalSlots % 7)) % 7;

  const dayItems = useMemo(
    () =>
      items
        .filter((i) => visibleOn(i.body, day))
        .sort((a, b) => a.body.start.localeCompare(b.body.start)),
    [items, day],
  );

  const codeItems = useMemo(
    () => items.filter((i) => i.body.kind === "code"),
    [items],
  );

  const chipsByDate = useMemo(() => {
    const map = new Map<string, DayChip[]>();
    for (const d of days) {
      const list: DayChip[] = [];
      if (tab !== "상대") {
        const myVisible = items
          .filter((i) => visibleOn(i.body, d))
          .sort((a, b) => a.body.start.localeCompare(b.body.start));
        for (const item of myVisible) {
          const swatch =
            item.body.kind === "code"
              ? MY_KIND_SWATCH.event
              : MY_KIND_SWATCH[item.body.kind];
          list.push({
            key: "me-" + item.id,
            swatch,
            label: formatDisplayTitle(item.body, today),
            done: item.body.done,
          });
        }
      }
      if (tab === "우리" && pairMonth.peer) {
        for (const ev of pairMonth.appointments) {
          if (ev.day === d) {
            list.push({
              key: "us-" + ev.id,
              swatch: role.우리,
              label: ev.title,
            });
          }
        }
      }
      if (tab !== "나" && pairMonth.peer) {
        const partnerVisible = pairMonth.shared
          .filter((sItem) =>
            visibleOn({ ...sItem.body, kind: "event" }, d),
          )
          .sort((a, b) => a.body.start.localeCompare(b.body.start));
        for (const pItem of partnerVisible) {
          list.push({
            key: "peer-" + pItem.id,
            swatch: role.상대,
            label: pItem.body.title,
          });
        }
      }
      map.set(d, list);
    }
    return map;
  }, [
    days,
    tab,
    items,
    today,
    pairMonth.peer,
    pairMonth.appointments,
    pairMonth.shared,
  ]);

  function describeEntry(e: Entry | null) {
    if (!e) return "삭제됨";
    const parts: string[] = [];
    if (e.kind !== "code") parts.push(e.date);
    parts.push(KIND_LABEL[e.kind]);
    if (e.kind === "journal") {
      parts.push(
        [e.mood || "기분 미선택", e.intensity || "강도 미선택"].join(" · "),
      );
    } else {
      parts.push(e.title);
    }
    if (e.kind === "event" || e.kind === "shift" || e.kind === "code") {
      parts.push(
        e.start
          ? `${e.start}–${e.end < e.start ? "다음 날 " : ""}${e.end}`
          : "종일",
      );
    }
    if (e.kind === "event" || e.kind === "shift") {
      parts.push(REPEAT_LABEL[e.repeat] || "한 번");
      parts.push(VISIBILITY_LABEL[e.visibility]);
      parts.push(e.remind ? "알림 켜짐" : "알림 꺼짐");
    }
    if (e.kind === "shift") {
      parts.push(e.imported ? "근무표 등록" : "직접 입력");
    }
    if (e.kind === "todo") {
      parts.push(e.done ? "완료" : "미완료");
    }
    return parts.join(" · ");
  }

  function renderScheduleRow(i: Item, index: number, total: number) {
    const title = formatDisplayTitle(
      { ...i.body, done: false },
      today,
    );

    const overnight = !!i.body.start && !!i.body.end && i.body.end < i.body.start;
    const carriedFromYesterday =
      overnight && !occurs(i.body, day) && occurs(i.body, offset(day, -1));

    const timeText = i.body.start
      ? carriedFromYesterday
        ? `전날 ${i.body.start} – ${i.body.end}`
        : `${i.body.start} – ${overnight ? "다음 날 " : ""}${i.body.end}`
      : "종일";

    const metaParts: string[] = [KIND_LABEL[i.body.kind]];
    if (REPEAT_LABEL[i.body.repeat]) metaParts.push(REPEAT_LABEL[i.body.repeat]);
    if (
      (i.body.kind === "event" || i.body.kind === "shift") &&
      i.body.visibility !== "private"
    ) {
      metaParts.push(VISIBILITY_LABEL[i.body.visibility]);
    }

    return (
      <View
        key={i.id}
        style={{
          flexDirection: "row",
          paddingVertical: 12,
          paddingHorizontal: 13,
          borderBottomWidth: index < total - 1 ? 1 : 0,
          borderBottomColor: c.border,
          gap: 10,
          backgroundColor: c.surface,
        }}
      >
        <View
          style={{
            width: 3,
            borderRadius: 2,
            backgroundColor: role.나.color,
          }}
        />
        <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
          <View style={s.rowBetween}>
            <View style={[s.row, { gap: 6, flex: 1 }]}>
              <Tag who="나" />
              <Text style={s.caption}>{metaParts.join(" · ")}</Text>
            </View>
            <Text
              style={[
                s.caption,
                {
                  fontWeight: "600",
                  color: overnight ? c.accent : c.muted,
                  fontVariant: ["tabular-nums"],
                },
              ]}
            >
              {timeText}
            </Text>
          </View>

          <Text
            style={[
              s.sub,
              i.body.done && {
                textDecorationLine: "line-through",
                color: c.muted,
              },
            ]}
          >
            {i.body.done ? "✓ " : ""}
            {title}
          </Text>

          <View style={[s.row, { gap: 6 }]}>
            {i.body.kind === "todo" && (
              <Btn
                compact
                chosen={!i.body.done}
                tone={i.body.done ? "outline" : "default"}
                text={i.body.done ? "완료 취소" : "완료"}
                onPress={() =>
                  save([{ id: i.id, body: { ...i.body, done: !i.body.done } }])
                }
              />
            )}
            <Btn
              compact
              tone="outline"
              text="편집"
              onPress={() => {
                setSheetOpen(false);
                setCodesOpen(false);
                setEdit(i);
                scroll.current?.scrollTo({ y: 0, animated: true });
              }}
            />
            <Btn
              compact
              tone="danger"
              text="삭제"
              onPress={() =>
                alert("기록을 삭제할까요?", title, [
                  { text: "취소" },
                  {
                    text: "삭제",
                    onPress: () => save([{ id: i.id, body: null }]),
                  },
                ])
              }
            />
          </View>
        </View>
      </View>
    );
  }

  function renderCodeRow(i: Item, index: number, total: number) {
    const overnight = !!i.body.start && !!i.body.end && i.body.end < i.body.start;
    const timeLabel = i.body.start
      ? `${i.body.start} – ${overnight ? "다음 날 " : ""}${i.body.end}`
      : "종일";
    return (
      <View
        key={i.id}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 10,
          paddingHorizontal: 13,
          borderBottomWidth: index < total - 1 ? 1 : 0,
          borderBottomColor: c.border,
          gap: 8,
          backgroundColor: c.surface,
        }}
      >
        <View style={[s.row, { flex: 1, minWidth: 0 }]}>
          <View
            style={{
              paddingVertical: 3,
              paddingHorizontal: 9,
              borderRadius: 7,
              backgroundColor: c.accentSoft,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "700", color: c.accent }}>
              {i.body.title}
            </Text>
          </View>
          <Text style={[s.muted, { fontVariant: ["tabular-nums"] }]}>
            {timeLabel}
          </Text>
        </View>
        <View style={[s.row, { gap: 6 }]}>
          <Btn
            compact
            tone="outline"
            text="편집"
            onPress={() => {
              setCodesOpen(false);
              setSheetOpen(false);
              setEdit(i);
              scroll.current?.scrollTo({ y: 0, animated: true });
            }}
          />
          <Btn
            compact
            tone="danger"
            text="삭제"
            onPress={() =>
              alert("기록을 삭제할까요?", i.body.title, [
                { text: "취소" },
                {
                  text: "삭제",
                  onPress: () => save([{ id: i.id, body: null }]),
                },
              ])
            }
          />
        </View>
      </View>
    );
  }

  function openEditorForKind(kind: Entry["kind"]) {
    setFabOpen(false);
    setSheetOpen(false);
    setCodesOpen(false);
    setRoster(false);
    setEdit({ body: fresh(day, kind) });
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  function openRosterFromFab() {
    setFabOpen(false);
    setSheetOpen(false);
    setCodesOpen(false);
    setEdit(null);
    setRoster(true);
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  const statusLine =
    (owner === "local"
      ? "이 기기에 저장 · 로컬 모드"
      : (!online ? "오프라인 · " : "") +
        (pending ? "동기화 대기 " + pending + "건" : "내 캘린더")) +
    (status ? " · " + status : "");

  const fabBottom = Math.max(insets.bottom, 12) + 6;
  const isMainCalendar = !edit && !roster;

  return (
    <Page>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.content}
      >
        {/* 상단 앱 헤더 및 동기화 상태줄 */}
        <View style={{ gap: 4 }}>
          <View style={s.rowBetween}>
            <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
              <Text style={s.heading}>데이위브</Text>
              <Text style={s.caption} numberOfLines={1}>
                {statusLine}
              </Text>
            </View>
            <View style={[s.row, { gap: 6 }]}>
              {isMainCalendar && codeItems.length > 0 && (
                <Btn
                  compact
                  tone="outline"
                  text={`코드 ${codeItems.length}`}
                  accessibilityLabel="근무 코드 사전"
                  onPress={() => {
                    setFabOpen(false);
                    setSheetOpen(false);
                    setCodesOpen(true);
                  }}
                />
              )}
              <Btn
                compact
                tone={settings ? "default" : "outline"}
                chosen={settings}
                text="계정"
                onPress={() => setSettings(!settings)}
              />
            </View>
          </View>
        </View>

        {/* 계정 및 동기화 패널 (SCR-03) */}
        {settings && (
          <View style={s.card}>
            <Text style={s.sub}>계정 및 데이터</Text>
            {owner === "local" ? (
              <Text style={s.muted}>
                서버 계정을 연결하려면 앱의 Supabase 환경설정이 필요해요. 현재는
                이 기기에만 안전하게 저장됩니다.
              </Text>
            ) : (
              <View style={s.row}>
                <Btn compact tone="outline" text="지금 동기화" onPress={sync} />
                <Btn
                  compact
                  tone="outline"
                  text="로그아웃"
                  onPress={() =>
                    alert(
                      "로그아웃",
                      pending
                        ? "미전송 " +
                            pending +
                            "건이 있습니다. 동기화하거나 기기에서 폐기하세요."
                        : "이 기기의 개인 데이터를 지웁니다.",
                      [
                        { text: "취소" },
                        { text: "동기화", onPress: sync },
                        {
                          text: "기기에서 지우고 로그아웃",
                          onPress: () => exit(false),
                        },
                      ],
                    )
                  }
                />
                <Btn
                  compact
                  tone="danger"
                  text="계정 삭제"
                  onPress={() =>
                    alert(
                      "계정과 데이터를 삭제할까요?",
                      "Apple 본인 확인 후 복원할 수 없습니다.",
                      [
                        { text: "취소" },
                        { text: "삭제", onPress: () => exit(true) },
                      ],
                    )
                  }
                />
              </View>
            )}
          </View>
        )}

        {/* 동기화 충돌 해결 카드 (SCR-04) */}
        {conflicts.map((v) => (
          <View
            key={v.id}
            style={[
              s.card,
              { borderColor: c.danger, backgroundColor: c.dangerSoft },
            ]}
          >
            <Text style={[s.sub, { color: c.danger }]}>
              다른 기기의 변경과 겹쳤어요
            </Text>
            {[true, false].map((m) => (
              <View
                key={String(m)}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  backgroundColor: c.surface,
                  gap: 8,
                }}
              >
                <Text style={s.body}>
                  {describeEntry(m ? v.local : v.remote)}
                </Text>
                <Btn
                  compact
                  chosen={m}
                  tone={m ? "default" : "outline"}
                  text={m ? "내 변경 유지" : "서버 변경 유지"}
                  onPress={() => {
                    store.resolve(v, m);
                    reload();
                    void sync();
                  }}
                />
              </View>
            ))}
          </View>
        ))}

        {/* 기록 편집(SCR-05) / 근무표 등록(SCR-06) / 메인 월간 달력(SCR-02) 전환 */}
        {edit ? (
          <View style={{ gap: 12 }}>
            {edit.body.kind === "code" && codeItems.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={s.groupLabel}>
                  등록된 근무 코드 ({codeItems.length}개)
                </Text>
                <View style={s.section}>
                  {codeItems.map((item, idx) =>
                    renderCodeRow(item, idx, codeItems.length),
                  )}
                </View>
              </View>
            )}
            <Editor
              key={(edit.id ?? "new") + "-" + edit.body.kind + "-" + edit.body.date}
              initial={edit.body}
              close={() => setEdit(null)}
              save={(e) => {
                try {
                  const canonical = items.find(
                    (i) =>
                      (e.kind === "journal" &&
                        i.body.kind === "journal" &&
                        i.body.date === e.date) ||
                      (e.kind === "code" &&
                        i.body.kind === "code" &&
                        i.body.title === e.title),
                  );
                  if (canonical && edit.id && edit.id !== canonical.id)
                    throw Error("같은 기록이 있습니다.");
                  save([{ id: edit.id ?? canonical?.id, body: e }]);
                  setEdit(null);
                  if (e.remind) {
                    if (Platform.OS === "ios")
                      void N.requestPermissionsAsync()
                        .then(() => reminders(store.items(), owner))
                        .catch((err) => alert("알림", message(err)));
                    else alert("알림", "기기 알림은 iOS에서만 지원됩니다.");
                  }
                } catch (err) {
                  alert("저장", message(err));
                }
              }}
            />
          </View>
        ) : roster ? (
          <Roster
            signed={owner !== "local" && online}
            month={month}
            items={items}
            save={save}
            close={() => setRoster(false)}
          />
        ) : (
          <>
            {/* 나 · 상대 · 우리 관점 세그먼트 컨트롤 */}
            <View
              style={{
                flexDirection: "row",
                padding: 3,
                borderRadius: 11,
                backgroundColor: c.pale,
                gap: 4,
              }}
            >
              {(["나", "상대", "우리"] as const).map((t) => {
                const active = t === tab;
                return (
                  <Pressable
                    key={t}
                    accessibilityRole="button"
                    accessibilityLabel={t}
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setTab(t);
                      setFabOpen(false);
                    }}
                    style={{
                      flex: 1,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      paddingVertical: 8,
                      borderRadius: 9,
                      backgroundColor: active ? c.surface : "transparent",
                    }}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: role[t].color,
                      }}
                    />
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: active ? "700" : "600",
                        color: active ? c.ink : c.muted,
                      }}
                    >
                      {t}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {tab === "나" && (
              <View style={[s.row, { gap: 10, paddingHorizontal: 2 }]}>
                {(
                  [
                    ["일정", MY_KIND_SWATCH.event],
                    ["근무", MY_KIND_SWATCH.shift],
                    ["투두", MY_KIND_SWATCH.todo],
                    ["디데이", MY_KIND_SWATCH.countdown],
                    ["하루 기록", MY_KIND_SWATCH.journal],
                  ] as const
                ).map(([label, sw]) => (
                  <View
                    key={label}
                    style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: sw.color,
                      }}
                    />
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: sw.text,
                      }}
                    >
                      {label}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {tab === "우리" && (
              <View style={[s.row, { gap: 10, paddingHorizontal: 2 }]}>
                {(["나", "상대", "우리"] as const).map((who) => (
                  <View
                    key={who}
                    style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: role[who].color,
                      }}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: role[who].text,
                      }}
                    >
                      {who} 일정
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {tab !== "나" && !!pairMonth.error && (
              <View style={s.errorBox}>
                <Text style={s.errorText}>{pairMonth.error}</Text>
              </View>
            )}

            {/* 공유 연결 상태 요약 바 (상대 · 우리 탭 미연결/로컬/오프라인 안내 및 바로 열기) */}
            {tab !== "나" && (!backend || owner === "local" || !online || !pairMonth.peer) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  tab === "우리" ? "우리의 약속 연결 열기" : "상대 일정 연결 열기"
                }
                onPress={() => {
                  setFabOpen(false);
                  setSheetOpen(true);
                }}
                style={[
                  s.noticeBox,
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    backgroundColor: role[tab].bg,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "700",
                      color: role[tab].text,
                    }}
                  >
                    {!backend || owner === "local"
                      ? "로컬 모드 · 계정 연결 시 상대와 공유할 수 있어요"
                      : !online
                        ? "오프라인 · 연결 후 공유 일정을 불러올 수 있어요"
                        : "초대 코드로 상대방과 1:1 캘린더를 연결해 보세요"}
                  </Text>
                  <Text style={s.caption}>
                    날짜나 이 안내를 누르면 상세 시트가 열려요.
                  </Text>
                </View>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: role[tab].text,
                  }}
                >
                  열기 ›
                </Text>
              </Pressable>
            )}

            {/* 7열 풀 월간 달력 시트: 날짜별 실제 제목 한 줄 칩 2개 + +N, 오늘 원형, 선택 대비 */}
            <View style={[s.section, { paddingTop: 10, paddingBottom: 4 }]}>
              <View
                style={[
                  s.rowBetween,
                  { paddingHorizontal: 10, paddingBottom: 8 },
                ]}
              >
                <View style={[s.row, { gap: 6 }]}>
                  <Btn
                    compact
                    tone="outline"
                    text="‹"
                    accessibilityLabel="이전 달"
                    onPress={() => move(-1)}
                  />
                  <Text
                    style={[
                      s.title,
                      {
                        minWidth: 102,
                        textAlign: "center",
                        fontVariant: ["tabular-nums"],
                      },
                    ]}
                  >
                    {day.slice(0, 4)}년 {Number(day.slice(5, 7))}월
                  </Text>
                  <Btn
                    compact
                    tone="outline"
                    text="›"
                    accessibilityLabel="다음 달"
                    onPress={() => move(1)}
                  />
                </View>
                <Btn
                  compact
                  tone={day === today ? "ghost" : "outline"}
                  text="오늘"
                  onPress={() => jumpToDate(ymd(new Date()))}
                />
              </View>

              {/* 요일 머리글 */}
              <View
                style={{
                  flexDirection: "row",
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                  paddingBottom: 5,
                }}
              >
                {["일", "월", "화", "수", "목", "금", "토"].map((d, idx) => (
                  <Text
                    key={d}
                    style={{
                      width: "14.2857%",
                      textAlign: "center",
                      fontSize: 12,
                      fontWeight: "600",
                      color:
                        idx === 0
                          ? c.danger
                          : idx === 6
                            ? role.나.text
                            : c.muted,
                    }}
                  >
                    {d}
                  </Text>
                ))}
              </View>

              {/* 날짜 그리드 */}
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {Array.from({ length: weekday }, (_, i) => (
                  <View
                    key={"lead-" + i}
                    style={{
                      width: "14.2857%",
                      minHeight: 82,
                      borderBottomWidth: 1,
                      borderRightWidth: i % 7 === 6 ? 0 : 1,
                      borderColor: "#eceef5",
                      backgroundColor: "#fafbfe",
                    }}
                  />
                ))}

                {days.map((d, idx) => {
                  const slot = weekday + idx;
                  const col = slot % 7;
                  const selected = d === day;
                  const isToday = d === today;
                  const chips = chipsByDate.get(d) ?? [];
                  const visibleChips = chips.slice(0, 2);
                  const remain = chips.length - visibleChips.length;

                  // 오늘 숫자는 항상 원형(22x22)으로 표시하고, 선택일과 명확히 대비
                  let numBg = "transparent";
                  let numBorderW = 0;
                  let numBorderColor = "transparent";
                  let numColor =
                    col === 0
                      ? c.danger
                      : col === 6
                        ? role.나.text
                        : c.ink;

                  if (isToday && selected) {
                    numBg = c.accent;
                    numColor = "#ffffff";
                    numBorderW = 2;
                    numBorderColor = c.ink;
                  } else if (isToday) {
                    numBg = c.accent;
                    numColor = "#ffffff";
                  } else if (selected) {
                    numBg = c.surface;
                    numColor = c.accent;
                    numBorderW = 1.5;
                    numBorderColor = c.accent;
                  }

                  return (
                    <Pressable
                      key={d}
                      onPress={() => selectDateAndOpen(d)}
                      accessibilityRole="button"
                      accessibilityLabel={d}
                      accessibilityState={{ selected }}
                      style={{
                        width: "14.2857%",
                        minHeight: 82,
                        paddingTop: 4,
                        paddingBottom: 4,
                        paddingHorizontal: 2,
                        borderBottomWidth: 1,
                        borderRightWidth: col === 6 ? 0 : 1,
                        borderColor: selected ? c.accent : "#eceef5",
                        backgroundColor: selected ? c.accentSoft : c.surface,
                        overflow: "hidden",
                        gap: 2,
                      }}
                    >
                      {/* 상단 날짜 숫자 (오늘 항상 원형) */}
                      <View
                        style={{
                          alignItems: "center",
                          justifyContent: "center",
                          height: 23,
                        }}
                      >
                        <View
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 11,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: numBg,
                            borderWidth: numBorderW,
                            borderColor: numBorderColor,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight:
                                isToday || selected ? "700" : "500",
                              color: numColor,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            {Number(d.slice(8))}
                          </Text>
                        </View>
                      </View>

                      {/* 등록된 실제 제목 칩 최대 2줄 + 나머지 +N */}
                      <View style={{ gap: 2, minWidth: 0 }}>
                        {visibleChips.map((chip) => (
                          <View
                            key={chip.key}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              backgroundColor: chip.swatch.bg,
                              borderLeftWidth: 2.5,
                              borderLeftColor: chip.swatch.color,
                              borderRadius: 3,
                              paddingHorizontal: 3,
                              height: 15,
                              minWidth: 0,
                              overflow: "hidden",
                            }}
                          >
                            <Text
                              numberOfLines={1}
                              ellipsizeMode="tail"
                              style={{
                                flex: 1,
                                fontSize: 10,
                                lineHeight: 13,
                                fontWeight: "600",
                                color: chip.swatch.text,
                                textDecorationLine: chip.done
                                  ? "line-through"
                                  : "none",
                              }}
                            >
                              {chip.label}
                            </Text>
                          </View>
                        ))}
                        {remain > 0 && (
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: 10,
                              lineHeight: 12,
                              fontWeight: "700",
                              color: c.muted,
                              paddingHorizontal: 3,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            +{remain}
                          </Text>
                        )}
                      </View>
                    </Pressable>
                  );
                })}

                {Array.from({ length: trailing }, (_, i) => (
                  <View
                    key={"trail-" + i}
                    style={{
                      width: "14.2857%",
                      minHeight: 82,
                      borderBottomWidth: 1,
                      borderRightWidth: i === trailing - 1 ? 0 : 1,
                      borderColor: "#eceef5",
                      backgroundColor: "#fafbfe",
                    }}
                  />
                ))}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {/* 우측 하단 + 고정 버튼 및 5개 빠른 추가 메뉴 (인프레임 & Safe Area 내 렌더링) */}
      {isMainCalendar && (
        <>
          {fabOpen && (
            <View
              style={[
                StyleSheet.absoluteFill,
                { zIndex: 30, justifyContent: "flex-end", alignItems: "flex-end" },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="추가 메뉴 닫기"
                onPress={() => setFabOpen(false)}
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: "rgba(27, 27, 45, 0.24)" },
                ]}
              />
              <View
                style={{
                  marginRight: 16,
                  marginBottom: fabBottom + 60,
                  width: 210,
                  borderRadius: 14,
                  backgroundColor: c.surface,
                  borderWidth: 1,
                  borderColor: c.border,
                  paddingVertical: 6,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                    borderBottomWidth: 1,
                    borderBottomColor: c.border,
                  }}
                >
                  <Text style={s.caption}>
                    {formatKoreanDay(day)} 기준 추가
                  </Text>
                </View>
                {FAB_MENU_ITEMS.map((menu, idx, arr) => {
                  const desc =
                    menu.action === "event"
                      ? "약속 · 근무 · 반복"
                      : menu.action === "todo"
                        ? "할 일 체크"
                        : menu.action === "countdown"
                          ? "기념일 · 남은 날"
                          : menu.action === "code"
                            ? `사전 ${codeItems.length}개 등록됨`
                            : "수동 · CSV · 사진";
                  return (
                    <Pressable
                      key={menu.label}
                      accessibilityRole="button"
                      accessibilityLabel={menu.label}
                      onPress={() => {
                        if (menu.action === "roster") {
                          openRosterFromFab();
                        } else {
                          openEditorForKind(menu.action);
                        }
                      }}
                      style={({ pressed }) => ({
                        paddingVertical: 10,
                        paddingHorizontal: 14,
                        backgroundColor: pressed ? c.accentSoft : c.surface,
                        borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                        borderBottomColor: "#eff0f6",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      })}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "700",
                          color: c.ink,
                        }}
                      >
                        {menu.label}
                      </Text>
                      <Text style={s.caption}>{desc}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fabOpen ? "추가 메뉴 닫기" : "빠른 추가 열기"}
            accessibilityState={{ expanded: fabOpen }}
            onPress={() => {
              setSheetOpen(false);
              setCodesOpen(false);
              setFabOpen((v) => !v);
            }}
            style={({ pressed }) => ({
              position: "absolute",
              right: 16,
              bottom: fabBottom,
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: fabOpen ? c.ink : c.accent,
              alignItems: "center",
              justifyContent: "center",
              zIndex: 35,
              opacity: pressed ? 0.86 : 1,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.22)",
            })}
          >
            <Text
              style={{
                color: "#ffffff",
                fontSize: 26,
                lineHeight: 28,
                fontWeight: "600",
              }}
            >
              {fabOpen ? "×" : "+"}
            </Text>
          </Pressable>
        </>
      )}

      {/* 날짜 터치 시에만 열리는 인프레임 슬라이드업 하단 시트 */}
      <BottomSheet
        open={isMainCalendar && sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={formatKoreanDay(day)}
        subtitle={`${day} · ${tab} 보기`}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            padding: 16,
            gap: 14,
          }}
        >
          {tab !== "상대" && (
            <View style={{ gap: 8 }}>
              <View style={s.rowBetween}>
                <View style={s.row}>
                  <Tag who="나" />
                  <Text style={s.sub}>내 기록</Text>
                  <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
                    {dayItems.length}건
                  </Text>
                </View>
                <View style={[s.row, { gap: 6 }]}>
                  <Btn
                    compact
                    tone="outline"
                    text="하루 기록"
                    onPress={() => openEditorForKind("journal")}
                  />
                  <Btn
                    compact
                    chosen
                    text="+ 기록 추가"
                    onPress={() => openEditorForKind("event")}
                  />
                </View>
              </View>

              {dayItems.length > 0 ? (
                <View style={s.section}>
                  {dayItems.map((item, idx) =>
                    renderScheduleRow(item, idx, dayItems.length),
                  )}
                </View>
              ) : (
                <View style={s.emptyBox}>
                  <Text style={s.body}>이 날짜에 등록된 내 일정이 없어요.</Text>
                  <Text style={s.muted}>
                    + 기록 추가 또는 우측 하단 + 버튼으로 일정, 투두, 디데이를
                    남겨 보세요.
                  </Text>
                </View>
              )}
            </View>
          )}

          {tab !== "나" && (
            <Pair
              key={owner + tab + day}
              owner={owner}
              date={day}
              online={online}
              tab={tab}
              onSyncChange={() => {
                void pairMonth.refresh();
              }}
            />
          )}
        </ScrollView>
      </BottomSheet>

      {/* 근무 코드 사전 관리 하단 시트 (상단 '코드 N' 버튼으로 접근 보존) */}
      <BottomSheet
        open={isMainCalendar && codesOpen}
        onClose={() => setCodesOpen(false)}
        title="근무 코드 사전"
        subtitle={`등록된 코드 ${codeItems.length}개`}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 16, gap: 12 }}
        >
          <View style={s.rowBetween}>
            <Text style={s.muted}>
              자주 쓰는 근무 시간표를 등록해 두면 근무표 첨부에서 바로 매칭돼요.
            </Text>
            <Btn
              compact
              chosen
              text="+ 근무코드 추가"
              onPress={() => openEditorForKind("code")}
            />
          </View>
          {codeItems.length > 0 ? (
            <View style={s.section}>
              {codeItems.map((item, idx) =>
                renderCodeRow(item, idx, codeItems.length),
              )}
            </View>
          ) : (
            <View style={s.emptyBox}>
              <Text style={s.body}>등록된 근무 코드가 아직 없어요.</Text>
            </View>
          )}
        </ScrollView>
      </BottomSheet>
    </Page>
  );
}
