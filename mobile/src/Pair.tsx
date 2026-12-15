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

export function usePairMonthData(
  owner: string,
  month: string,
  online: boolean,
  enabled: boolean,
) {
  const activeQuery = !!backend && owner !== "local" && online && enabled;
  const queryKey = `${owner}:${month}`;
  const [snapshot, setSnapshot] = useState<{
    key: string;
    peer: string;
    shared: SharedEntry[];
    appointments: Appointment[];
    error: string;
  }>({
    key: "",
    peer: "",
    shared: [],
    appointments: [],
    error: "",
  });
  const aliveRef = useRef(true);

  const refresh = useCallback(
    async (active: () => boolean = () => aliveRef.current) => {
      if (!backend || owner === "local" || !online || !enabled) return;
      const monthDays = dates(month);
      const firstDay = monthDays[0];
      const lastDay = monthDays[monthDays.length - 1];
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
            .gte("day", firstDay)
            .lte("day", lastDay),
        ]);
        if (!active()) return;
        const problem = result.find((v) => v.error)?.error;
        if (problem) throw problem;
        setSnapshot({
          key: queryKey,
          peer: result[0].data?.peer ?? "",
          shared: result[1].data ?? [],
          appointments: result[2].data ?? [],
          error: "",
        });
      } catch (e) {
        if (active()) {
          setSnapshot({
            key: queryKey,
            peer: "",
            shared: [],
            appointments: [],
            error: message(e),
          });
        }
      }
    },
    [owner, month, online, enabled, queryKey],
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
    peer: valid ? snapshot.peer : "",
    shared: valid ? snapshot.shared : [],
    appointments: valid ? snapshot.appointments : [],
    error: valid ? snapshot.error : "",
    refresh,
  };
}

function formatSharedTime(entry: Entry, day: string) {
  if (!entry.start) return "종일";
  if (!entry.end) return entry.start;
  const overnight = entry.end < entry.start;
  const carried =
    overnight &&
    !occurs(entry, day) &&
    occurs(entry, offset(day, -1));
  if (carried) return `전날 ${entry.start} – ${entry.end}`;
  return `${entry.start} – ${overnight ? "다음 날 " : ""}${entry.end}`;
}

export function Pair({
  owner,
  date,
  online,
  tab,
  onSyncChange,
}: {
  owner: string;
  date: string;
  online: boolean;
  tab: string;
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
      if (!backend || !online) return;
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
  }, [refresh]);

  const partnerItems = useMemo(
    () =>
      shared
        .filter((i) => visibleOn({ ...i.body, kind: "event" }, date))
        .sort((a, b) => a.body.start.localeCompare(b.body.start)),
    [shared, date],
  );

  async function act(
    fn: () => PromiseLike<{ error: any; data?: any }>,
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

  const activeWho = tab === "우리" ? "우리" : "상대";

  if (!backend || owner === "local") {
    return (
      <View style={s.emptyBox}>
        <View style={s.row}>
          <Tag who={activeWho} />
          <Text style={s.caption}>로컬 모드 안내</Text>
        </View>
        <Text style={s.sub}>계정을 연결하면 상대방을 초대할 수 있어요.</Text>
        <Text style={s.muted}>
          {tab === "우리"
            ? "현재는 이 기기에만 저장되는 로컬 모드예요. 계정 로그인 후 1:1 초대 코드로 연결하면 상대 공개 일정과 우리의 공동 약속을 함께 관리할 수 있어요."
            : "현재는 이 기기에만 저장되는 로컬 모드예요. 계정 로그인 후 초대 코드를 연결하면 상대가 공개한 근무와 일정을 날짜별로 볼 수 있어요."}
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
          상대 일정과 공동 약속은 기기에 저장하지 않고 연결된 동안 최신 공개
          범위로만 불러와요.
        </Text>
      </View>
    );
  }

  if (!peer) {
    return (
      <View style={{ gap: 10 }}>
        <View style={s.rowBetween}>
          <View style={s.row}>
            <Tag who={activeWho} />
            <Text style={s.sub}>
              {tab === "우리" ? "우리의 약속" : "상대 일정"}
            </Text>
          </View>
          <Text style={s.caption}>1:1 초대 연결</Text>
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
    <View style={{ gap: 14 }}>
      {!!error && (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{error}</Text>
        </View>
      )}

      {/* 1. 상대 공개 일정 목록 (상대 탭 · 우리 탭 공통) */}
      <View style={{ gap: 8 }}>
        <View style={s.rowBetween}>
          <View style={s.row}>
            <Tag who="상대" />
            <Text style={s.sub}>상대 일정</Text>
          </View>
          <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
            {formatKoreanDay(date)} · {partnerItems.length}건
          </Text>
        </View>

        {partnerItems.length > 0 ? (
          <View style={s.section}>
            {partnerItems.map((i, idx) => {
              const isBusyOnly =
                i.body.visibility === "busy" || i.body.title === "바쁨";
              const overnight =
                !!i.body.start && !!i.body.end && i.body.end < i.body.start;
              return (
                <View
                  key={i.id}
                  style={{
                    flexDirection: "row",
                    paddingVertical: 12,
                    paddingHorizontal: 13,
                    gap: 10,
                    borderBottomWidth: idx < partnerItems.length - 1 ? 1 : 0,
                    borderBottomColor: c.border,
                    backgroundColor: c.surface,
                  }}
                >
                  <View
                    style={{
                      width: 3,
                      borderRadius: 2,
                      backgroundColor: role.상대.color,
                    }}
                  />
                  <View style={{ flex: 1, gap: 5, minWidth: 0 }}>
                    <View style={s.rowBetween}>
                      <View style={[s.row, { gap: 6 }]}>
                        <Tag who="상대" />
                        <Text style={s.caption}>
                          {isBusyOnly ? "바쁨만 공개" : "상세 공개"}
                        </Text>
                      </View>
                      <Text
                        style={[
                          s.caption,
                          {
                            fontWeight: "600",
                            color: overnight ? role.상대.text : c.muted,
                            fontVariant: ["tabular-nums"],
                          },
                        ]}
                      >
                        {formatSharedTime(i.body, date)}
                      </Text>
                    </View>
                    <Text
                      style={[
                        s.sub,
                        isBusyOnly && { color: c.muted },
                      ]}
                    >
                      {i.body.title}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={s.emptyBox}>
            <Text style={s.body}>선택한 날에 공개된 상대 일정이 없어요.</Text>
            <Text style={s.muted}>
              상대가 바쁨만 또는 상세 공개로 지정한 근무와 일정만 표시돼요.
            </Text>
          </View>
        )}
      </View>

      {/* 2. 우리 탭 전용: 공동 약속 목록 및 추가·수정 영역 */}
      {tab === "우리" && (
        <View style={{ gap: 8 }}>
          <View style={s.rowBetween}>
            <View style={s.row}>
              <Tag who="우리" />
              <Text style={s.sub}>우리의 약속</Text>
            </View>
            <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
              함께 관리 · {events.length}건
            </Text>
          </View>

          <View style={s.section}>
            {events.length > 0 ? (
              events.map((i) => {
                const isTarget = editing === i.id;
                return (
                  <View
                    key={i.id}
                    style={{
                      flexDirection: "row",
                      paddingVertical: 12,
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
                        <View style={[s.row, { gap: 6 }]}>
                          <Tag who="우리" />
                          <Text style={s.caption}>
                            {isTarget ? "수정 중" : "공동 약속"}
                          </Text>
                        </View>
                        <Text
                          style={[
                            s.caption,
                            { fontVariant: ["tabular-nums"] },
                          ]}
                        >
                          종일 · 공유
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
              })
            ) : (
              <View
                style={{
                  paddingVertical: 14,
                  paddingHorizontal: 14,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                  gap: 4,
                }}
              >
                <Text style={s.body}>함께 잡은 약속이 아직 없어요.</Text>
                <Text style={s.muted}>
                  쉬는 날이 겹치면 아래에서 두 사람의 공동 약속을 추가해 보세요.
                </Text>
              </View>
            )}

            <View
              style={{
                padding: 13,
                gap: 10,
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
        </View>
      )}

      {/* 하단 연결 관리 영역 */}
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
