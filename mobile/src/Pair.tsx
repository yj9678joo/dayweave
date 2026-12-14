import { useState, useEffect, useCallback } from "react";
import { View, Text, Alert } from "react-native";
import { backend } from "./backend";
import { Btn, Field, Tag, role, s, message } from "./ui";
import { visibleOn, type Entry } from "./domain";
type Appointment = { id: string; day: string; title: string };
export function Pair({
  owner,
  date,
  online,
  tab,
}: {
  owner: string;
  date: string;
  online: boolean;
  tab: string;
}) {
  const [ticket, setTicket] = useState(""),
    [invite, setInvite] = useState(""),
    [peer, setPeer] = useState(""),
    [name, setName] = useState(""),
    [editing, setEditing] = useState("");
  const [shared, setShared] = useState<{ id: string; body: Entry }[]>([]),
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
  async function act(
    fn: () => PromiseLike<{ error: any; data?: any }>,
    after?: (v: any) => void,
  ) {
    try {
      const r = await fn();
      if (r.error) throw r.error;
      after?.(r.data);
      await refresh();
    } catch (e) {
      Alert.alert("공유 일정", message(e));
    }
  }
  if (!backend || owner === "local")
    return (
      <Text style={s.muted}>계정을 연결하면 상대방을 초대할 수 있어요.</Text>
    );
  if (!online) return <Text>공유 일정을 보려면 인터넷에 연결해 주세요.</Text>;
  return (
    <View style={s.card}>
      <Text
        style={[
          s.sub,
          { color: tab === "우리" ? role.우리.color : role.상대.color },
        ]}
      >
        {tab === "우리" ? "우리의 약속" : "상대 일정"}
      </Text>
      {!!error && <Text>{error}</Text>}
      {!peer ? (
        <>
          <Btn
            text="초대 코드 만들기"
            onPress={() => act(() => backend!.rpc("new_invite"), setInvite)}
          />
          {!!invite && <Text selectable>{invite}</Text>}
          <Field
            label="상대의 초대 코드"
            autoCapitalize="none"
            value={ticket}
            onChangeText={setTicket}
          />
          <Btn
            text="연결"
            onPress={() =>
              act(() => backend!.rpc("join_pair", { ticket: ticket.trim() }))
            }
          />
        </>
      ) : (
        <>
          {shared
            .filter((i) => visibleOn({ ...i.body, kind: "event" }, date))
            .map((i) => (
              <View
                key={i.id}
                style={[
                  s.card,
                  {
                    borderLeftWidth: 4,
                    borderLeftColor: role.상대.color,
                    backgroundColor: role.상대.bg,
                  },
                ]}
              >
                <View style={s.row}>
                  <Tag who="상대" />
                  <Text style={s.sub}>{i.body.title}</Text>
                </View>
                <Text style={s.muted}>{i.body.start || "종일"}</Text>
              </View>
            ))}
          {tab === "우리" && (
            <>
              {events.map((i) => (
                <View
                  key={i.id}
                  style={[
                    s.card,
                    {
                      borderLeftWidth: 4,
                      borderLeftColor: role.우리.color,
                      backgroundColor: role.우리.bg,
                    },
                  ]}
                >
                  <View style={s.row}>
                    <Tag who="우리" />
                    <Text style={s.sub}>{i.title}</Text>
                  </View>
                  <View style={s.row}>
                    <Btn
                      text="수정"
                      onPress={() => {
                        setEditing(i.id);
                        setName(i.title);
                      }}
                    />
                    <Btn
                      text="삭제"
                      onPress={() =>
                        act(() =>
                          backend!.from("appointments").delete().eq("id", i.id),
                        )
                      }
                    />
                  </View>
                </View>
              ))}
              <Field
                label="공동 약속 이름"
                value={name}
                onChangeText={setName}
              />
              <Btn
                text={editing ? "약속 수정 저장" : "공동 약속 추가"}
                chosen
                color={role.우리.color}
                disabled={!name.trim()}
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
            </>
          )}
          <Btn
            text="연결 해제"
            onPress={() =>
              Alert.alert("연결을 해제할까요?", "공동 약속도 삭제됩니다.", [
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
        </>
      )}
    </View>
  );
}
