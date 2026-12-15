import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { backend } from "./backend";
import { dates, occurs, offset, visibleOn, type Entry } from "./domain";
import {
  Btn,
  Field,
  Tag,
  alert,
  c,
  formatKoreanDay,
  message,
  role,
  s,
} from "./ui";

export type Appointment = { id: string; day: string; title: string };
export type SharedEntry = { id: string; body: Entry };

export function buildCalendarGridDays(month: string) {
  const monthDays = dates(month);
  const firstDow = new Date(monthDays[0] + "T12:00:00").getDay();
  const leading = Array.from({ length: firstDow }, (_, i) =>
    offset(monthDays[0], -(firstDow - i)),
  );
  const totalSoFar = leading.length + monthDays.length;
  const trailingCount = (7 - (totalSoFar % 7)) % 7;
  const lastDay = monthDays[monthDays.length - 1];
  const trailing = Array.from({ length: trailingCount }, (_, i) =>
    offset(lastDay, i + 1),
  );
  const all = [...leading, ...monthDays, ...trailing];
  const weeks: { date: string; inMonth: boolean }[][] = [];
  for (let i = 0; i < all.length; i += 7) {
    weeks.push(
      all.slice(i, i + 7).map((d) => ({
        date: d,
        inMonth: d.slice(0, 7) === month,
      })),
    );
  }
  return {
    monthDays,
    weeks,
    rangeStart: all[0],
    rangeEnd: all[all.length - 1],
  };
}

export function usePairMonthData(
  owner: string,
  rangeStart: string,
  rangeEnd: string,
  online: boolean,
  enabled: boolean,
) {
  const activeQuery = !!backend && owner !== "local" && online && enabled;
  const queryKey = `${owner}:${rangeStart}:${rangeEnd}`;
  const [snapshot, setSnapshot] = useState<{
    key: string;
    loaded: boolean;
    peer: string;
    shared: SharedEntry[];
    appointments: Appointment[];
    error: string;
  }>({
    key: "",
    loaded: false,
    peer: "",
    shared: [],
    appointments: [],
    error: "",
  });
  const aliveRef = useRef(true);

  const refresh = useCallback(
    async (active: () => boolean = () => aliveRef.current) => {
      if (!backend || owner === "local" || !online || !enabled) return;
      try {
        const result = await Promise.all([
          backend
            .from("partners")
            .select("peer")
            .eq("member", owner)
            .maybeSingle(),
          backend.rpc("shared_schedule"),
          backend
            .from("appointments")
            .select("id,day,title")
            .gte("day", rangeStart)
            .lte("day", rangeEnd),
        ]);
        if (!active()) return;
        const problem = result.find((v) => v.error)?.error;
        if (problem) throw problem;
        setSnapshot({
          key: queryKey,
          loaded: true,
          peer: result[0].data?.peer ?? "",
          shared: result[1].data ?? [],
          appointments: result[2].data ?? [],
          error: "",
        });
      } catch (e) {
        if (active()) {
          setSnapshot({
            key: queryKey,
            loaded: true,
            peer: "",
            shared: [],
            appointments: [],
            error: message(e),
          });
        }
      }
    },
    [owner, rangeStart, rangeEnd, online, enabled, queryKey],
  );

  useEffect(() => {
    aliveRef.current = true;
    if (!activeQuery) {
      return () => {
        aliveRef.current = false;
      };
    }
    let mounted = true;
    const read = () => {
      void refresh(() => mounted && aliveRef.current);
    };
    read();
    const t = setInterval(read, 10000);
    return () => {
      mounted = false;
      aliveRef.current = false;
      clearInterval(t);
    };
  }, [refresh, activeQuery]);

  const valid = activeQuery && snapshot.key === queryKey;
  return {
    loading: activeQuery && !valid,
    loaded: valid && snapshot.loaded,
    peer: valid ? snapshot.peer : "",
    shared: valid ? snapshot.shared : [],
    appointments: valid ? snapshot.appointments : [],
    error: valid ? snapshot.error : "",
    refresh,
  };
}

export function formatSharedTime(entry: Entry, day: string) {
  if (!entry.start) return "종일";
  if (!entry.end) return entry.start;
  const overnight = entry.end < entry.start;
  const carried =
    overnight && !occurs(entry, day) && occurs(entry, offset(day, -1));
  if (carried) return `전날 ${entry.start} – ${entry.end}`;
  return `${entry.start} – ${overnight ? "다음 날 " : ""}${entry.end}`;
}

export function Pair({
  owner,
  date,
  online,
  showPeer = true,
  showJoint = true,
  manageOnly = false,
  onSyncChange,
}: {
  owner: string;
  date: string;
  online: boolean;
  showPeer?: boolean;
  showJoint?: boolean;
  manageOnly?: boolean;
  onSyncChange?: () => void;
}) {
  const [ticket, setTicket] = useState(""),
    [invite, setInvite] = useState(""),
    [peer, setPeer] = useState(""),
    [name, setName] = useState(""),
    [editing, setEditing] = useState("");
  const [shared, setShared] = useState<SharedEntry[]>([]),
    [events, setEvents] = useState<Appointment[]>([]),
    [error, setError] = useState("");

  const refresh = useCallback(
    async (active: () => boolean = () => true) => {
      if (!backend || owner === "local" || !online) return;
      const result = await Promise.all([
        backend
          .from("partners")
          .select("peer")
          .eq("member", owner)
          .maybeSingle(),
        backend.rpc("shared_schedule"),
        backend.from("appointments").select("id,day,title").eq("day", date),
      ]);
      if (!active()) return;
      const problem = result.find((v) => v.error)?.error;
      if (problem) {
        setShared([]);
        setEvents([]);
        setPeer("");
        throw problem;
      }
      setPeer(result[0].data?.peer ?? "");
      setShared(result[1].data ?? []);
      setEvents(result[2].data ?? []);
      setError("");
    },
    [owner, date, online],
  );

  useEffect(() => {
    if (!backend || owner === "local" || !online) return;
    let mounted = true;
    const read = () => {
      refresh(() => mounted).catch((e) => {
        if (mounted) setError(message(e));
      });
    };
    read();
    const t = setInterval(read, 10000);
    return () => {
      mounted = false;
      clearInterval(t);
    };
  }, [refresh, owner, online]);

  const partnerItems = useMemo(
    () =>
      shared
        .filter((i) => visibleOn({ ...i.body, kind: "event" }, date))
        .sort((a, b) => a.body.start.localeCompare(b.body.start)),
    [shared, date],
  );

  async function act(
    fn: () => PromiseLike<{ error: unknown; data?: unknown }>,
    after?: (v: any) => void,
  ) {
    try {
      const r = await fn();
      if (r.error) throw r.error;
      after?.(r.data);
      await refresh();
      onSyncChange?.();
    } catch (e) {
      alert("공유 일정", message(e));
    }
  }

  const activeWho = showJoint ? "우리" : "너";

  if (!backend || owner === "local") {
    return (
      <View style={s.emptyBox}>
        <View style={s.row}>
          <Tag who={activeWho} />
          <Text style={s.caption}>로컬 모드 안내</Text>
        </View>
        <Text style={s.sub}>계정을 연결하면 상대방을 초대할 수 있어요.</Text>
        <Text style={s.muted}>
          현재는 이 기기에만 저장되는 로컬 모드예요. 계정 로그인 후 1:1 초대
          코드로 연결하면 너(상대 공개 일정)와 우리(공동 약속)를 함께 볼 수
          있어요.
        </Text>
      </View>
    );
  }

  if (!online) {
    return (
      <View style={s.emptyBox}>
        <View style={s.row}>
          <Tag who={activeWho} />
          <Text style={s.caption}>오프라인 상태</Text>
        </View>
        <Text style={s.sub}>공유 일정을 보려면 인터넷에 연결해 주세요.</Text>
        <Text style={s.muted}>
          너와 우리 일정은 기기에 영구 저장하지 않고 온라인 상태에서 최신 공개
          권한으로만 불러와요.
        </Text>
      </View>
    );
  }

  if (!peer) {
    return (
      <View style={{ gap: 10 }}>
        <View style={s.rowBetween}>
          <View style={s.row}>
            <Tag who="너" />
            <Tag who="우리" />
            <Text style={s.sub}>1:1 공유 연결</Text>
          </View>
          <Text style={s.caption}>미연결</Text>
        </View>

        {!!error && (
          <View style={s.errorBox}>
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        <View style={s.section}>
          <View style={{ padding: 14, gap: 10 }}>
            <View style={{ gap: 2 }}>
              <Text style={s.groupLabel}>내 초대 코드 보내기</Text>
              <Text style={s.caption}>
                발급된 코드는 24시간 동안 한 번 사용할 수 있어요.
              </Text>
            </View>
            <Btn
              tone={invite ? "outline" : "default"}
              chosen={!invite}
              text="초대 코드 만들기"
              onPress={() => act(() => backend!.rpc("new_invite"), setInvite)}
            />
            {!!invite && (
              <View style={s.noticeBox}>
                <Text style={s.caption}>
                  아래 코드를 길게 눌러 복사한 뒤 상대방에게 전달하세요
                </Text>
                <Text
                  selectable
                  style={{
                    fontSize: 14,
                    fontWeight: "700",
                    color: c.accent,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {invite}
                </Text>
              </View>
            )}
          </View>

          <View style={s.divider} />

          <View style={{ padding: 14, gap: 10 }}>
            <Field
              label="상대의 초대 코드"
              hint="전달받은 코드 입력"
              placeholder="초대 코드 붙여넣기"
              autoCapitalize="none"
              autoCorrect={false}
              value={ticket}
              onChangeText={setTicket}
            />
            <Btn
              chosen
              color={role[activeWho].color}
              text="연결"
              onPress={() =>
                act(() => backend!.rpc("join_pair", { ticket: ticket.trim() }))
              }
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {!!error && (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{error}</Text>
        </View>
      )}

      {!manageOnly && showPeer && partnerItems.length > 0 && (
        <View style={{ gap: 6 }}>
          <View style={s.rowBetween}>
            <View style={s.row}>
              <Tag who="너" />
              <Text style={s.sub}>상대 공개 일정</Text>
            </View>
            <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
              {partnerItems.length}건
            </Text>
          </View>
          <View style={s.section}>
            {partnerItems.map((i, idx) => {
              const isBusyOnly =
                i.body.visibility === "busy" || i.body.title === "바쁨";
              return (
                <View
                  key={i.id}
                  style={{
                    flexDirection: "row",
                    paddingVertical: 11,
                    paddingHorizontal: 13,
                    gap: 10,
                    borderBottomWidth: idx < partnerItems.length - 1 ? 1 : 0,
                    borderBottomColor: c.border,
                    backgroundColor: role.너.bg,
                  }}
                >
                  <View
                    style={{
                      width: 3,
                      borderRadius: 2,
                      backgroundColor: role.너.color,
                    }}
                  />
                  <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
                    <View style={s.rowBetween}>
                      <Tag who="너" />
                      <Text
                        style={[
                          s.caption,
                          { fontVariant: ["tabular-nums"] },
                        ]}
                      >
                        {formatSharedTime(i.body, date)}
                      </Text>
                    </View>
                    <Text style={[s.sub, isBusyOnly && { color: c.muted }]}>
                      {i.body.title}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {showJoint && (
        <View style={s.section}>
          {!manageOnly &&
            events.map((i) => {
              const isTarget = editing === i.id;
              return (
                <View
                  key={i.id}
                  style={{
                    flexDirection: "row",
                    paddingVertical: 11,
                    paddingHorizontal: 13,
                    gap: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: c.border,
                    backgroundColor: isTarget ? role.우리.bg : c.surface,
                  }}
                >
                  <View
                    style={{
                      width: 3,
                      borderRadius: 2,
                      backgroundColor: role.우리.color,
                    }}
                  />
                  <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
                    <View style={s.rowBetween}>
                      <Tag who="우리" />
                      <Text style={s.caption}>
                        {isTarget ? "수정 중" : "종일 · 공동 약속"}
                      </Text>
                    </View>
                    <Text style={s.sub}>{i.title}</Text>
                    <View style={[s.row, { gap: 6 }]}>
                      <Btn
                        compact
                        tone="outline"
                        text="수정"
                        onPress={() => {
                          setEditing(i.id);
                          setName(i.title);
                        }}
                      />
                      <Btn
                        compact
                        tone="danger"
                        text="삭제"
                        onPress={() =>
                          act(() =>
                            backend!
                              .from("appointments")
                              .delete()
                              .eq("id", i.id),
                          )
                        }
                      />
                    </View>
                  </View>
                </View>
              );
            })}

          <View
            style={{
              padding: 12,
              gap: 9,
              backgroundColor: editing ? role.우리.bg : c.paper,
            }}
          >
            <Field
              label="공동 약속 이름"
              hint={editing ? "선택한 약속 수정" : formatKoreanDay(date)}
              placeholder="예: 저녁 식사, 영화 관람"
              value={name}
              onChangeText={setName}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              {!!editing && (
                <Btn
                  tone="outline"
                  text="수정 취소"
                  onPress={() => {
                    setEditing("");
                    setName("");
                  }}
                />
              )}
              <Btn
                full
                chosen
                color={role.우리.color}
                disabled={!name.trim()}
                text={editing ? "약속 수정 저장" : "공동 약속 추가"}
                onPress={() =>
                  act(
                    () =>
                      editing
                        ? backend!
                            .from("appointments")
                            .update({ title: name.trim(), day: date })
                            .eq("id", editing)
                        : backend!
                            .from("appointments")
                            .insert({
                              a: owner,
                              b: peer,
                              title: name.trim(),
                              day: date,
                            }),
                    () => {
                      setName("");
                      setEditing("");
                    },
                  )
                }
              />
            </View>
          </View>
        </View>
      )}

      <View
        style={[
          s.rowBetween,
          {
            paddingTop: 2,
            paddingHorizontal: 2,
          },
        ]}
      >
        <Text style={s.caption}>1:1 캘린더 연결됨</Text>
        <Btn
          compact
          tone="danger"
          text="연결 해제"
          onPress={() =>
            alert("연결을 해제할까요?", "공동 약속도 삭제됩니다.", [
              { text: "취소" },
              {
                text: "해제",
                onPress: () =>
                  act(
                    () => backend!.rpc("leave_pair"),
                    () => setInvite(""),
                  ),
              },
            ])
          }
        />
      </View>
    </View>
  );
}
