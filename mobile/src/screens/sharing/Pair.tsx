import { useState, useEffect, useRef } from "react";
import { View, Text, Alert, Pressable } from "react-native";
import { backend } from "../../shared/backend";
import {
  Btn,
  Field,
  Tag,
  role,
  s,
  message,
  type RoleKey,
} from "../../shared/ui";
import { visibleOn, type Entry } from "../../shared/domain";
import {
  createPartnerAuthority,
  visiblePreviewsForPartnerSnapshot,
  type PartnerAccessSnapshot,
  type PartnerAuthority,
  type SharedAppointmentRow,
} from "../../features/sharing/partnerAccess";
import {
  isPartnerDetailEditable,
  previewVisibleOn,
  type SessionPreview,
} from "../../features/records/eventDraft";
import { PreviewCard } from "./PreviewCard";

type Appointment = SharedAppointmentRow;

export function Pair({
  owner,
  date,
  online,
  tab,
  authority,
  previews = [],
  refreshToken = 0,
  onOpenCreate,
  onEditPartnerItem,
  onEditAppointment,
  onEditPreview,
  onDeletePreview,
  onPeerChange,
  onPartnerSnapshot,
}: {
  owner: string;
  date: string;
  online: boolean;
  tab: RoleKey;
  authority?: PartnerAuthority;
  previews?: SessionPreview[];
  refreshToken?: number;
  onOpenCreate?: (target: RoleKey) => void;
  onEditPartnerItem?: (
    item: { id: string; body: Entry },
    peerId: string,
  ) => void;
  onEditAppointment?: (appt: Appointment) => void;
  onEditPreview?: (preview: SessionPreview) => void;
  onDeletePreview?: (previewId: string) => void;
  onPeerChange?: (peer: string) => void;
  onPartnerSnapshot?: (snapshot: PartnerAccessSnapshot) => void;
}) {
  const [fallbackAuthority] = useState(() =>
    createPartnerAuthority(owner, () => backend),
  );
  const activeAuthority = authority ?? fallbackAuthority;
  const [authState, setAuthState] = useState(() => activeAuthority.getState());
  const [ticket, setTicket] = useState(""),
    [invite, setInvite] = useState(""),
    [name, setName] = useState(""),
    [editing, setEditing] = useState("");
  const viewTokenRef = useRef<symbol | null>(null);
  const callbacksRef = useRef({ onPeerChange, onPartnerSnapshot });

  useEffect(() => {
    callbacksRef.current = { onPeerChange, onPartnerSnapshot };
  }, [onPeerChange, onPartnerSnapshot]);

  const snapshot: PartnerAccessSnapshot =
    !backend || owner === "local"
      ? { loaded: true, suspended: false, peerId: "", shared: [] }
      : authState.snapshot;
  const loaded = snapshot.loaded;
  const suspended = Boolean(snapshot.suspended);
  const peer = suspended ? "" : snapshot.peerId;
  const shared = !suspended && peer ? snapshot.shared : [];
  const events =
    !suspended && peer && authState.appointmentsDate === date
      ? authState.appointments
      : [];
  const error =
    suspended || authState.appointmentsDate === date ? authState.uiError : "";

  const effectivePreviews = visiblePreviewsForPartnerSnapshot(
    previews,
    snapshot,
  );

  const editableSharedIds = new Set(
    shared
      .filter((item) => isPartnerDetailEditable(item.body))
      .map((item) => item.id),
  );

  const visiblePreviews = effectivePreviews.filter(
    (p) =>
      previewVisibleOn(p, date) &&
      (tab === "상대"
        ? p.draft.target === "상대"
        : p.draft.target === "상대" || p.draft.target === "우리"),
  );
  const overlaidPartnerIds = new Set(
    effectivePreviews
      .filter(
        (p) =>
          p.originSource === "partner" &&
          p.originId &&
          p.draft.target === "상대" &&
          (!loaded || editableSharedIds.has(p.originId)),
      )
      .map((p) => p.originId!),
  );
  const overlaidAppointmentIds = new Set(
    effectivePreviews
      .filter(
        (p) =>
          p.originSource === "appointment" &&
          p.originId &&
          p.draft.target === "우리",
      )
      .map((p) => p.originId!),
  );

  useEffect(() => {
    const token = activeAuthority.attachView(date);
    viewTokenRef.current = token;
    let prevSnapshot = activeAuthority.getSnapshot();

    const unsubscribe = activeAuthority.subscribe((next) => {
      if (viewTokenRef.current !== token) return;
      setAuthState(next);
      if (!next.snapshot.peerId && !next.snapshot.suspended) {
        setEditing("");
        setName("");
      }
      if (next.snapshot !== prevSnapshot) {
        prevSnapshot = next.snapshot;
        callbacksRef.current.onPeerChange?.(next.snapshot.peerId);
        callbacksRef.current.onPartnerSnapshot?.(next.snapshot);
      }
    });

    const read = () => {
      if (!backend || owner === "local" || !online) return;
      void activeAuthority.refresh({ date, viewToken: token, online });
    };
    read();
    const t = setInterval(read, 10000);
    return () => {
      if (viewTokenRef.current === token) {
        viewTokenRef.current = null;
      }
      clearInterval(t);
      unsubscribe();
      activeAuthority.detachView(token);
    };
  }, [activeAuthority, owner, date, online, refreshToken]);

  async function act<T = unknown>(
    fn: () => PromiseLike<{ error: unknown; data?: T | null }>,
    after?: (v: any) => void,
    options?: { unlink?: boolean },
  ) {
    const token = viewTokenRef.current ?? undefined;
    const outcome = await activeAuthority.runAction(fn, {
      date,
      viewToken: token,
      unlink: options?.unlink,
      onSuccess: after,
    });
    if (!outcome.ok && (!token || viewTokenRef.current === token)) {
      Alert.alert("공유 일정", message(outcome.error));
    }
  }

  const previewSection =
    visiblePreviews.length > 0 && onEditPreview && onDeletePreview ? (
      <>
        {visiblePreviews.map((p) => (
          <PreviewCard
            key={p.previewId}
            preview={p}
            onEdit={onEditPreview}
            onRemove={onDeletePreview}
          />
        ))}
      </>
    ) : null;

  const createAction = onOpenCreate ? (
    <View style={s.row}>
      <Btn
        text={tab === "우리" ? "+ 우리 일정 만들기" : "+ 상대 일정 만들기"}
        chosen
        color={role[tab].color}
        onPress={() => onOpenCreate(tab)}
      />
    </View>
  ) : null;

  if (!backend || owner === "local") {
    return (
      <View style={{ gap: 10 }}>
        {previewSection}
        {createAction}
        <Text style={s.muted}>계정을 연결하면 상대방을 초대할 수 있어요.</Text>
      </View>
    );
  }

  if (!online) {
    return (
      <View style={{ gap: 10 }}>
        {previewSection}
        {createAction}
        <Text>공유 일정을 보려면 인터넷에 연결해 주세요.</Text>
      </View>
    );
  }

  return (
    <View style={s.card}>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text
          style={[
            s.sub,
            { color: tab === "우리" ? role.우리.color : role.상대.color },
          ]}
        >
          {tab === "우리" ? "우리의 약속" : "상대 일정"}
        </Text>
        {onOpenCreate && (
          <Btn
            text="+ 일정 만들기"
            chosen
            color={role[tab].color}
            onPress={() => onOpenCreate(tab)}
          />
        )}
      </View>
      {!!error && <Text>{error}</Text>}
      {previewSection}
      {suspended ? null : !peer ? (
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
            .filter(
              (i) =>
                !overlaidPartnerIds.has(i.id) &&
                visibleOn({ ...i.body, kind: "event" }, date),
            )
            .map((i) => {
              const editable = isPartnerDetailEditable(i.body);
              const timeLabel = i.body.start
                ? i.body.end
                  ? `${i.body.start} – ${i.body.end < i.body.start ? "다음 날 " : ""}${i.body.end}`
                  : i.body.start
                : "종일";
              if (!editable) {
                return (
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
                    <Text style={s.muted}>{timeLabel} · 바쁨만 공개</Text>
                  </View>
                );
              }
              return (
                <Pressable
                  key={i.id}
                  accessibilityRole="button"
                  accessibilityLabel={`상대 일정 ${i.body.title} 편집`}
                  onPress={() => onEditPartnerItem?.(i, peer)}
                  style={[
                    s.card,
                    {
                      borderLeftWidth: 4,
                      borderLeftColor: role.상대.color,
                      backgroundColor: role.상대.bg,
                    },
                  ]}
                >
                  <View style={[s.row, { justifyContent: "space-between" }]}>
                    <View style={s.row}>
                      <Tag who="상대" />
                      <Text style={s.sub}>{i.body.title}</Text>
                    </View>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: "#a86e10",
                      }}
                    >
                      탭하여 편집 ›
                    </Text>
                  </View>
                  <Text style={s.muted}>{timeLabel}</Text>
                </Pressable>
              );
            })}
          {tab === "우리" && (
            <>
              {events
                .filter((i) => !overlaidAppointmentIds.has(i.id))
                .map((i) => (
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
                          if (onEditAppointment) {
                            onEditAppointment(i);
                          } else {
                            setEditing(i.id);
                            setName(i.title);
                          }
                        }}
                      />
                      <Btn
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
                      { unlink: true },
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
