import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import NetInfo from "@react-native-community/netinfo";
import * as Apple from "expo-apple-authentication";
import * as N from "expo-notifications";
import { backend, appleCredential, signIn } from "../backend";
import { dates, fresh, visibleOn, ymd, type Entry, type Item } from "../domain";
import { CalendarStore, prepareStore } from "../store";
import { Btn, Tag, alert, c, role, s, message, type RoleKey } from "../ui";
import { Editor } from "../Editor";
import { Pair } from "../Pair";
import { Roster } from "../Roster";
import { reminders } from "../reminders";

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
    <SafeAreaView style={s.page}>
      <View style={s.content}>
        <Text style={s.heading}>데이위브</Text>
        <Text>
          {owner === null
            ? "계정 확인 중…"
            : owner
              ? "저장소 준비 중…"
              : "내 근무표와 함께할 날을 한눈에 보세요."}
        </Text>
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
            <>
              <Text style={s.muted}>Apple 로그인은 iOS에서만 지원됩니다.</Text>
              <Btn text="로컬 모드로 열기" onPress={() => setOwner("local")} />
            </>
          ))}
        <Text>{error}</Text>
      </View>
    </SafeAreaView>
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
  function row(i: Item) {
    let title = i.body.title;
    if (i.body.kind === "countdown") {
      const diff =
        (Date.parse(i.body.date) - Date.parse(ymd(new Date()))) / 86400000;
      title +=
        diff === 0 ? " · D-DAY" : diff > 0 ? " · D-" + diff : " · D+" + -diff;
    }
    if (i.body.kind === "journal")
      title =
        [i.body.mood, i.body.intensity].filter(Boolean).join(" · ") || title;
    const isSchedule = i.body.kind !== "code";
    return (
      <View
        style={[
          s.card,
          isSchedule && {
            borderLeftWidth: 4,
            borderLeftColor: role.나.color,
          },
        ]}
        key={i.id}
      >
        <View style={s.row}>
          {isSchedule && <Tag who="나" />}
          <Text style={s.sub}>
            {i.body.done ? "✓ " : ""}
            {title}
          </Text>
        </View>
        <Text style={s.muted}>
          {i.body.start
            ? i.body.start +
              " – " +
              (i.body.end < i.body.start ? "다음 날 " : "") +
              i.body.end
            : i.body.date}
        </Text>
        <View style={s.row}>
          {i.body.kind === "todo" && (
            <Btn
              text={i.body.done ? "완료 취소" : "완료"}
              onPress={() =>
                save([{ id: i.id, body: { ...i.body, done: !i.body.done } }])
              }
            />
          )}
          <Btn
            text="편집"
            onPress={() => {
              setEdit(i);
              scroll.current?.scrollTo({ y: 0 });
            }}
          />
          <Btn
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
    );
  }
  return (
    <SafeAreaView style={s.page}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
      >
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={s.heading}>데이위브</Text>
          <Btn text="계정" onPress={() => setSettings(!settings)} />
        </View>
        <Text style={s.muted}>
          {owner === "local"
            ? "이 기기에 저장 · 로컬 모드"
            : (!online ? "오프라인 · " : "") +
              (pending ? "동기화 대기 " + pending + "건" : "내 캘린더")}
          {status ? " · " + status : ""}
        </Text>
        {settings && (
          <View style={s.card}>
            {owner === "local" ? (
              <Text>
                서버 계정을 연결하려면 앱의 Supabase 환경설정이 필요해요.
              </Text>
            ) : (
              <>
                <Btn text="지금 동기화" onPress={sync} />
                <Btn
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
              </>
            )}
          </View>
        )}
        {conflicts.map((v) => (
          <View key={v.id} style={s.card}>
            <Text style={s.sub}>다른 기기의 변경과 겹쳤어요</Text>
            {[true, false].map((m) => (
              <View key={String(m)}>
                <Text>{JSON.stringify(m ? v.local : v.remote)}</Text>
                <Btn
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
            <View style={s.row}>
              {(["나", "상대", "우리"] as const).map((t) => (
                <Btn
                  key={t}
                  text={t}
                  chosen={t === tab}
                  color={role[t].color}
                  onPress={() => setTab(t)}
                />
              ))}
            </View>
            {tab === "우리" && (
              <View style={s.row}>
                {(["나", "상대", "우리"] as const).map((who) => (
                  <Text
                    key={who}
                    style={{
                      fontSize: 12,
                      fontWeight: "600",
                      color: role[who].color,
                    }}
                  >
                    ● {who} 일정
                  </Text>
                ))}
              </View>
            )}
            <View style={[s.row, { justifyContent: "space-between" }]}>
              <Btn text="‹" onPress={() => move(-1)} />
              <Text style={s.sub}>
                {day.slice(0, 4)}년 {Number(day.slice(5, 7))}월
              </Text>
              <Btn text="›" onPress={() => move(1)} />
              <Btn text="오늘" onPress={() => changeDay(ymd(new Date()))} />
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
                <Text
                  key={d}
                  style={{
                    width: "14.28%",
                    textAlign: "center",
                    color: c.muted,
                  }}
                >
                  {d}
                </Text>
              ))}
              {Array.from({ length: weekday }, (_, i) => (
                <View key={"b" + i} style={{ width: "14.28%" }} />
              ))}
              {days.map((d) => (
                <Pressable
                  key={d}
                  onPress={() => changeDay(d)}
                  accessibilityLabel={d}
                  style={{
                    width: "14.28%",
                    height: 48,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 8,
                    backgroundColor: d === day ? role[tab].color : "transparent",
                  }}
                >
                  <Text style={{ color: d === day ? "white" : c.ink }}>
                    {Number(d.slice(8))}
                  </Text>
                  <Text
                    style={{
                      fontSize: 8,
                      color: d === day ? "white" : role.나.color,
                    }}
                  >
                    {tab !== "상대" && items.some((i) => visibleOn(i.body, d))
                      ? "●"
                      : " "}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.sub}>{day} 일정</Text>
            {tab !== "상대" &&
              items
                .filter((i) => visibleOn(i.body, day))
                .sort((a, b) => a.body.start.localeCompare(b.body.start))
                .map(row)}
            {tab === "나" ? (
              <>
                <View style={s.row}>
                  <Btn
                    text="+ 기록 추가"
                    chosen
                    onPress={() => setEdit({ body: fresh(day) })}
                  />
                  <Btn text="근무표 등록" onPress={() => setRoster(true)} />
                  <Btn
                    text="코드 추가"
                    onPress={() => setEdit({ body: fresh(day, "code") })}
                  />
                </View>
                {items.filter((i) => i.body.kind === "code").map(row)}
              </>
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
    </SafeAreaView>
  );
}
