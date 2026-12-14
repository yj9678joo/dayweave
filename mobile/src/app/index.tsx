import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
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
import { Pair } from "../Pair";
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

  const today = ymd(new Date());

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

  function save(rows: { id?: string; body: Entry | null }[]) {
    store.save(rows);
    reload();
    if (online) void sync();
  }

  function changeDay(date: string) {
    setDay(date);
    setEdit(null);
    setRoster(false);
  }

  function move(n: number) {
    const d = new Date(day + "T12:00:00");
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    changeDay(ymd(d));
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

  const days = dates(day.slice(0, 7)),
    weekday = new Date(days[0] + "T12:00:00").getDay();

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
    let title = i.body.title;
    if (i.body.kind === "countdown") {
      const diff =
        (Date.parse(i.body.date) - Date.parse(today)) / 86400000;
      title +=
        diff === 0 ? " · D-DAY" : diff > 0 ? " · D-" + diff : " · D+" + -diff;
    }
    if (i.body.kind === "journal") {
      title =
        [i.body.mood, i.body.intensity].filter(Boolean).join(" · ") || title;
    }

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
          <Text
            style={[
              s.muted,
              { fontVariant: ["tabular-nums"] },
            ]}
          >
            {timeLabel}
          </Text>
        </View>
        <View style={[s.row, { gap: 6 }]}>
          <Btn
            compact
            tone="outline"
            text="편집"
            onPress={() => {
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

  const statusLine =
    (owner === "local"
      ? "이 기기에 저장 · 로컬 모드"
      : (!online ? "오프라인 · " : "") +
        (pending ? "동기화 대기 " + pending + "건" : "내 캘린더")) +
    (status ? " · " + status : "");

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
            <View style={{ gap: 2 }}>
              <Text style={s.heading}>데이위브</Text>
              <Text style={s.caption}>{statusLine}</Text>
            </View>
            <Btn
              compact
              tone={settings ? "default" : "outline"}
              chosen={settings}
              text="계정"
              onPress={() => setSettings(!settings)}
            />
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

        {/* 기록 편집(SCR-05) / 근무표 등록(SCR-06) / 메인 달력(SCR-02) 전환 */}
        {edit ? (
          <Editor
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
        ) : roster ? (
          <Roster
            signed={owner !== "local" && online}
            month={day.slice(0, 7)}
            items={items}
            save={save}
            close={() => setRoster(false)}
          />
        ) : (
          <>
            {/* 나 · 상대 · 우리 관점 세그먼트 컨트롤 (TimeTree 공유 관점 구분) */}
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
                    onPress={() => setTab(t)}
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

            {/* 월간 달력 시트 (Apple Calendar 월간 요약 계층) */}
            <View style={[s.section, { padding: 12, gap: 10 }]}>
              <View style={s.rowBetween}>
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
                        minWidth: 104,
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
                  onPress={() => changeDay(ymd(new Date()))}
                />
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {["일", "월", "화", "수", "목", "금", "토"].map((d, idx) => (
                  <Text
                    key={d}
                    style={{
                      width: "14.28%",
                      textAlign: "center",
                      fontSize: 12,
                      fontWeight: "600",
                      paddingVertical: 4,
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

                {Array.from({ length: weekday }, (_, i) => (
                  <View key={"b" + i} style={{ width: "14.28%", height: 50 }} />
                ))}

                {days.map((d) => {
                  const selected = d === day;
                  const isToday = d === today;
                  const col = new Date(d + "T12:00:00").getDay();
                  const visibleEntries =
                    tab !== "상대"
                      ? items.filter((i) => visibleOn(i.body, d))
                      : [];
                  const primaryShift = visibleEntries.find(
                    (i) => i.body.kind === "shift" && occurs(i.body, d),
                  );
                  const hasOther = visibleEntries.some(
                    (i) => i !== primaryShift,
                  );

                  const dayColor = selected
                    ? "#ffffff"
                    : isToday
                      ? c.accent
                      : col === 0
                        ? c.danger
                        : c.ink;

                  return (
                    <Pressable
                      key={d}
                      onPress={() => changeDay(d)}
                      accessibilityRole="button"
                      accessibilityLabel={d}
                      accessibilityState={{ selected }}
                      style={{
                        width: "14.28%",
                        height: 52,
                        alignItems: "center",
                        justifyContent: "flex-start",
                        paddingTop: 4,
                        borderRadius: 10,
                        backgroundColor: selected
                          ? c.accent
                          : isToday
                            ? c.accentSoft
                            : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: selected || isToday ? "700" : "500",
                          color: dayColor,
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {Number(d.slice(8))}
                      </Text>
                      <View
                        style={{
                          height: 18,
                          alignItems: "center",
                          justifyContent: "center",
                          flexDirection: "row",
                          gap: 2,
                        }}
                      >
                        {primaryShift ? (
                          <View
                            style={{
                              paddingHorizontal: 4,
                              paddingVertical: 1,
                              borderRadius: 4,
                              maxWidth: 36,
                              backgroundColor: selected
                                ? "rgba(255,255,255,0.24)"
                                : role.나.bg,
                            }}
                          >
                            <Text
                              numberOfLines={1}
                              style={{
                                fontSize: 10,
                                fontWeight: "700",
                                color: selected ? "#ffffff" : role.나.text,
                              }}
                            >
                              {primaryShift.body.title}
                            </Text>
                          </View>
                        ) : null}
                        {hasOther && (
                          <Text
                            style={{
                              fontSize: 8,
                              lineHeight: 10,
                              color: selected ? "#ffffff" : role.나.color,
                            }}
                          >
                            ●
                          </Text>
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 선택한 날 상세 타임라인 헤더 및 빠른 액션 (Fantastical 월간+목록 흐름) */}
            <View style={{ gap: 10 }}>
              <View style={s.rowBetween}>
                <View style={{ gap: 2 }}>
                  <Text style={s.title}>{formatKoreanDay(day)}</Text>
                  <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
                    {day} 일정
                    {tab !== "상대" ? ` · 내 기록 ${dayItems.length}건` : ""}
                  </Text>
                </View>
                {tab === "나" && (
                  <Btn
                    compact
                    chosen
                    text="+ 기록 추가"
                    onPress={() => setEdit({ body: fresh(day) })}
                  />
                )}
              </View>

              {tab !== "상대" &&
                (dayItems.length > 0 ? (
                  <View style={s.section}>
                    {dayItems.map((item, idx) =>
                      renderScheduleRow(item, idx, dayItems.length),
                    )}
                  </View>
                ) : (
                  <View style={s.emptyBox}>
                    <Text style={s.body}>선택한 날에 등록된 내 일정이 없어요.</Text>
                    <Text style={s.muted}>
                      {tab === "나"
                        ? "+ 기록 추가로 일정·근무·할 일을 남기거나 월간 근무표를 한 번에 등록해 보세요."
                        : "나 탭에서 일정을 추가하거나 아래에서 공동 약속을 잡아 보세요."}
                    </Text>
                  </View>
                ))}
            </View>

            {/* 나 탭: 근무표 및 근무 코드 사전 / 상대·우리 탭: 공유 패널(SCR-08) */}
            {tab === "나" ? (
              <View style={{ gap: 10 }}>
                <View style={s.rowBetween}>
                  <View style={{ gap: 2 }}>
                    <Text style={s.sub}>근무표와 코드 사전</Text>
                    <Text style={s.caption}>
                      자주 쓰는 근무 시간표를 코드로 등록해 두면 한 달 근무표를
                      빠르게 채울 수 있어요.
                    </Text>
                  </View>
                </View>

                <View style={s.row}>
                  <Btn
                    tone="outline"
                    text="근무표 등록"
                    onPress={() => setRoster(true)}
                  />
                  <Btn
                    tone="outline"
                    text="코드 추가"
                    onPress={() => setEdit({ body: fresh(day, "code") })}
                  />
                </View>

                {codeItems.length > 0 ? (
                  <View style={s.section}>
                    {codeItems.map((item, idx) =>
                      renderCodeRow(item, idx, codeItems.length),
                    )}
                  </View>
                ) : (
                  <View style={s.noticeBox}>
                    <Text style={[s.body, { fontWeight: "600", color: c.accent }]}>
                      등록된 근무 코드가 아직 없어요
                    </Text>
                    <Text style={s.muted}>
                      코드 추가에서 D, E, N, OFF 같은 근무 코드와 시간을 먼저
                      만들어 두세요.
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <Pair
                key={owner + tab + day}
                owner={owner}
                date={day}
                online={online}
                tab={tab}
              />
            )}
          </>
        )}
      </ScrollView>
    </Page>
  );
}
