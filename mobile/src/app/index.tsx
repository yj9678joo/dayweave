import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Alert,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import NetInfo from "@react-native-community/netinfo";
import * as Apple from "expo-apple-authentication";
import * as N from "expo-notifications";
import { backend, appleCredential, signIn } from "../backend";
import { dates, fresh, visibleOn, ymd, type Entry, type Item } from "../domain";
import {
  calendarDotOnDay,
  createEventDraft,
  createPartnerAuthority,
  draftFromAppointment,
  draftFromEntry,
  draftFromPartnerItem,
  hasPartnerDetailAccess,
  isPartnerOriginDraft,
  isPartnerOriginPreview,
  lockPartnerOriginDraft,
  previewVisibleOn,
  reconcileEditorWithPartnerSnapshot,
  reconcilePartnerOriginPreviews,
  reconcileSelfPreviewsWithItems,
  shouldRevokeOpenEditor,
  visiblePreviewsForPartnerSnapshot,
  type EditorSubmitResult,
  type EventDraft,
  type ManagedEditorSession,
  type PartnerAccessSnapshot,
  type PartnerEditorState,
  type SessionPreview,
} from "../eventDraft";
import { CalendarStore } from "../store";
import { Btn, Tag, c, role, s, message, type RoleKey } from "../ui";
import { AddRecordSheet, Editor } from "../Editor";
import { Pair } from "../Pair";
import { PreviewCard } from "../PreviewCard";
import { Roster } from "../Roster";
import { reminders } from "../reminders";

export default function Home() {
  const [owner, setOwner] = useState<string | null>(backend ? null : "local"),
    [error, setError] = useState("");
  useEffect(() => {
    if (!backend) return;
    const { data } = backend.auth.onAuthStateChange((_, session) =>
      setOwner(session?.user.id ?? ""),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  if (owner) return <Calendar key={owner} owner={owner} />;
  return (
    <SafeAreaView style={s.page}>
      <View style={s.content}>
        <Text style={s.heading}>데이위브</Text>
        <Text>
          {owner === null
            ? "계정 확인 중…"
            : "내 근무표와 함께할 날을 한눈에 보세요."}
        </Text>
        {owner !== null && (
          <Apple.AppleAuthenticationButton
            buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={12}
            style={{ height: 48 }}
            onPress={() => signIn().catch((e) => setError(message(e)))}
          />
        )}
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
  const [partnerAuthority] = useState(() =>
    createPartnerAuthority(owner, () => backend),
  );
  const [editorState, setEditorState] = useState<PartnerEditorState>({
      active: null,
      suspendedPartner: null,
    }),
    [previews, setPreviews] = useState<SessionPreview[]>([]),
    [partnerAccess, setPartnerAccess] = useState<PartnerAccessSnapshot>(() =>
      partnerAuthority.getSnapshot(),
    ),
    [adding, setAdding] = useState(false),
    [roster, setRoster] = useState(false),
    [settings, setSettings] = useState(false);

  const editorSession = editorState.active;
  const peerId = partnerAccess.suspended ? "" : partnerAccess.peerId;

  const applyPartnerSnapshot = useCallback(
    (snapshot: PartnerAccessSnapshot) => {
      if (!alive.current) return;
      setPartnerAccess(snapshot);
      setPreviews((prev) => reconcilePartnerOriginPreviews(prev, snapshot));
      setEditorState((prev) =>
        reconcileEditorWithPartnerSnapshot(prev, snapshot),
      );
    },
    [],
  );

  const refreshPartnerAccess = useCallback(async () => {
    if (!backend || owner === "local" || !alive.current) return;
    await partnerAuthority.refresh();
  }, [owner, partnerAuthority]);

  useEffect(() => {
    let lastSnapshot = partnerAuthority.getSnapshot();
    applyPartnerSnapshot(lastSnapshot);
    const unsubscribe = partnerAuthority.subscribe((next) => {
      if (next.snapshot !== lastSnapshot) {
        lastSnapshot = next.snapshot;
        applyPartnerSnapshot(next.snapshot);
      }
    });
    return () => {
      unsubscribe();
    };
  }, [partnerAuthority, applyPartnerSnapshot]);

  const reload = useCallback(() => {
    if (!alive.current) return;
    const nextItems = store.items();
    setItems(nextItems);
    setPreviews((prev) => reconcileSelfPreviewsWithItems(prev, nextItems));
    setPending(store.count());
    setConflicts(store.conflicts());
  }, [store]);

  const sync = useCallback(async () => {
    if (!backend || !alive.current) return;
    try {
      await store.sync(backend, () => alive.current);
      if (alive.current) setStatus("");
    } catch (e) {
      if (alive.current) setStatus(message(e));
    } finally {
      reload();
    }
  }, [store, reload]);

  useEffect(() => {
    alive.current = true;
    partnerAuthority.activate();
    if (backend && owner !== "local") {
      void refreshPartnerAccess();
    }
    const off = NetInfo.addEventListener((info) => {
      const up = !!info.isConnected && info.isInternetReachable !== false;
      setOnline(up);
      if (up) {
        void sync();
        void refreshPartnerAccess();
      }
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void sync();
        void refreshPartnerAccess();
      }
    });
    const t = setInterval(() => {
      if (AppState.currentState === "active" && backend) void sync();
    }, 30000);
    return () => {
      alive.current = false;
      partnerAuthority.dispose();
      off();
      sub.remove();
      clearInterval(t);
    };
  }, [sync, owner, refreshPartnerAccess, partnerAuthority]);

  const watchingPartnerOutsidePair =
    online &&
    Boolean(backend) &&
    owner !== "local" &&
    (tab === "나" || roster) &&
    (previews.some(isPartnerOriginPreview) ||
      isPartnerOriginDraft(editorSession?.draft) ||
      Boolean(editorState.suspendedPartner));

  useEffect(() => {
    if (!watchingPartnerOutsidePair) return;
    void refreshPartnerAccess();
    const timer = setInterval(() => {
      void refreshPartnerAccess();
    }, 10000);
    return () => clearInterval(timer);
  }, [watchingPartnerOutsidePair, refreshPartnerAccess]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    void reminders(items, owner).catch((e) => {
      if (alive.current) setStatus(message(e));
    });
  }, [items, owner]);

  function save(rows: { id?: string; body: Entry | null }[]) {
    store.save(rows);
    reload();
    if (online) void sync();
  }

  function openEditor(draft: EventDraft, isEditing = false) {
    const locked = isPartnerOriginDraft(draft)
      ? lockPartnerOriginDraft(draft)
      : draft;
    if (
      isPartnerOriginDraft(locked) &&
      shouldRevokeOpenEditor(locked, partnerAccess)
    ) {
      return;
    }
    const session: ManagedEditorSession = {
      key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      baselineDraft: locked,
      draft: locked,
      isEditing,
    };
    setEditorState((prev) => ({
      active: session,
      suspendedPartner: prev.suspendedPartner,
    }));
  }

  const handleEditorDraftChange = useCallback((nextDraft: EventDraft) => {
    setEditorState((prev) =>
      prev.active
        ? { ...prev, active: { ...prev.active, draft: nextDraft } }
        : prev,
    );
  }, []);

  const closeActiveEditor = useCallback(() => {
    setEditorState((prev) =>
      reconcileEditorWithPartnerSnapshot(
        { active: null, suspendedPartner: prev.suspendedPartner },
        partnerAuthority.getSnapshot(),
      ),
    );
  }, [partnerAuthority]);

  function removePreview(previewId: string) {
    setPreviews((prev) => prev.filter((p) => p.previewId !== previewId));
  }

  function changeDay(date: string) {
    setDay(date);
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
      partnerAuthority.dispose();
      const { error } = await backend.auth.signOut({ scope: "local" });
      if (error) throw error;
      store.clear();
      setPreviews([]);
      setEditorState({ active: null, suspendedPartner: null });
      await reminders([], "");
    } catch (e) {
      alive.current = true;
      partnerAuthority.activate();
      Alert.alert("계정", message(e));
    }
  }

  async function handleEditorSubmit(result: EditorSubmitResult) {
    if (result.mode === "session-preview") {
      const existingMatch = previews.find(
        (p) =>
          (result.draft.previewId && p.previewId === result.draft.previewId) ||
          (result.draft.id &&
            p.originId === result.draft.id &&
            p.originSource === result.draft.source),
      );
      const isPartner =
        isPartnerOriginDraft(result.draft) ||
        (existingMatch ? isPartnerOriginPreview(existingMatch) : false);
      if (isPartner) {
        const originId = existingMatch?.originId ?? result.draft.id;
        const originPeer =
          existingMatch?.originPeerId ??
          result.draft.partnerPeerId ??
          (peerId || undefined);
        if (!hasPartnerDetailAccess(originId, originPeer, partnerAccess)) {
          if (partnerAccess.suspended) {
            setEditorState((prev) =>
              reconcileEditorWithPartnerSnapshot(prev, partnerAccess),
            );
            return;
          }
          setPreviews((prev) =>
            prev.filter(
              (p) =>
                p.previewId !== existingMatch?.previewId &&
                !(isPartnerOriginPreview(p) && p.originId === originId),
            ),
          );
          setEditorState({ active: null, suspendedPartner: null });
          return;
        }
        const previewId =
          existingMatch?.previewId ??
          `preview-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const resolvedPeer = peerId || originPeer;
        const lockedDraft = {
          ...lockPartnerOriginDraft(result.draft),
          id: originId,
          partnerPeerId: resolvedPeer,
          previewId,
        };
        const nextPreview: SessionPreview = {
          previewId,
          originId,
          originSource: "partner",
          originPeerId: resolvedPeer,
          draft: lockedDraft,
          reason: result.reason,
          updatedAt: Date.now(),
        };
        setPreviews((prev) => [
          ...prev.filter((p) => p.previewId !== previewId),
          nextPreview,
        ]);
        if (tab === "나") setTab("상대");
        setEditorState((prev) => ({ ...prev, active: null }));
        return;
      }

      const previewId =
        existingMatch?.previewId ??
        `preview-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nextPreview: SessionPreview = {
        previewId,
        originId: existingMatch?.originId ?? result.draft.id,
        originSource: existingMatch?.originSource ?? result.draft.source,
        draft: { ...result.draft, previewId },
        reason: result.reason,
        updatedAt: Date.now(),
      };
      setPreviews((prev) => [
        ...prev.filter((p) => p.previewId !== previewId),
        nextPreview,
      ]);
      if (result.draft.target === "상대" && tab === "나") {
        setTab("상대");
      } else if (result.draft.target === "우리" && tab === "나") {
        setTab("우리");
      }
      setEditorState((prev) => ({ ...prev, active: null }));
      return;
    }

    if (isPartnerOriginDraft(result.draft)) {
      setEditorState((prev) => ({ ...prev, active: null }));
      return;
    }

    if (result.mode === "shared-appointment") {
      if (!backend || !peerId) {
        Alert.alert("공유 일정", "상대와 연결된 온라인 상태에서 저장할 수 있어요.");
        return;
      }
      const outcome = await partnerAuthority.runAction(() =>
        result.id
          ? backend!
              .from("appointments")
              .update(result.appointment)
              .eq("id", result.id)
          : backend!.from("appointments").insert({
              a: owner,
              b: peerId,
              ...result.appointment,
            }),
      );
      if (!outcome.ok) {
        Alert.alert("공유 일정", message(outcome.error));
        return;
      }
      if (result.draft.previewId) removePreview(result.draft.previewId);
      if (tab === "나") setTab("우리");
      closeActiveEditor();
      return;
    }

    try {
      const e = result.entry;
      const validSelfId =
        result.draft.source === "self" &&
        result.id &&
        items.some((it) => it.id === result.id)
          ? result.id
          : undefined;
      const canonical = items.find(
        (i) =>
          (e.kind === "journal" &&
            i.body.kind === "journal" &&
            i.body.date === e.date) ||
          (e.kind === "code" &&
            i.body.kind === "code" &&
            i.body.title === e.title),
      );
      if (canonical && validSelfId && validSelfId !== canonical.id) {
        throw Error("같은 기록이 있습니다.");
      }
      save([{ id: validSelfId ?? canonical?.id, body: e }]);
      if (result.draft.previewId) removePreview(result.draft.previewId);
      closeActiveEditor();
      if (e.remind && Platform.OS !== "web") {
        void N.requestPermissionsAsync()
          .then(() => reminders(store.items(), owner))
          .catch((err) => Alert.alert("알림", message(err)));
      }
    } catch (err) {
      if (Platform.OS === "web") window.alert(message(err));
      else Alert.alert("저장", message(err));
    }
  }

  const canPersistShared = Boolean(
    backend && owner !== "local" && online && peerId,
  );
  const activePreviews = useMemo(
    () =>
      reconcileSelfPreviewsWithItems(
        visiblePreviewsForPartnerSnapshot(previews, partnerAccess),
        items,
      ),
    [previews, partnerAccess, items],
  );
  const days = dates(day.slice(0, 7)),
    weekday = new Date(days[0] + "T12:00:00").getDay();
  const overlaidSelfIds = new Set(
    activePreviews
      .filter(
        (p) =>
          p.originSource === "self" &&
          p.originId &&
          p.draft.target === "나",
      )
      .map((p) => p.originId!),
  );
  const selfDayPreviews = activePreviews.filter(
    (p) => p.draft.target === "나" && previewVisibleOn(p, day),
  );

  function hasDotOn(d: string) {
    return calendarDotOnDay(d, tab, items, activePreviews, partnerAccess);
  }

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
            onPress={() =>
              openEditor(draftFromEntry(i.body, { id: i.id }), true)
            }
          />
          <Btn
            text="삭제"
            onPress={() => {
              if (Platform.OS === "web") {
                if (window.confirm(`‘${title}’ 기록을 삭제할까요?`)) {
                  save([{ id: i.id, body: null }]);
                }
                return;
              }
              Alert.alert("기록을 삭제할까요?", title, [
                { text: "취소" },
                {
                  text: "삭제",
                  onPress: () => save([{ id: i.id, body: null }]),
                },
              ]);
            }}
          />
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={[s.page, Platform.OS === "web" && {
      width: "100%", maxWidth: 640, alignSelf: "center",
    }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
      >
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={s.heading}>데이위브</Text>
          {Platform.OS !== "web" && (
            <Btn text="계정" onPress={() => setSettings(!settings)} />
          )}
        </View>
        <Text style={s.muted}>
          {Platform.OS === "web"
            ? "이 브라우저에 저장 · 기기 알림과 동기화는 앱에서 지원해요"
            : owner === "local"
            ? "이 기기에 저장 · 로컬 모드"
            : (!online ? "오프라인 · " : "") +
              (pending ? "동기화 대기 " + pending + "건" : "내 캘린더")}
          {activePreviews.length
            ? ` · 임시 미리보기 ${activePreviews.length}건`
            : ""}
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
                    Alert.alert(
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
                    Alert.alert(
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
        {roster ? (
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
              {days.map((d) => {
                const dotKind = hasDotOn(d);
                return (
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
                      backgroundColor:
                        d === day ? role[tab].color : "transparent",
                    }}
                  >
                    <Text style={{ color: d === day ? "white" : c.ink }}>
                      {Number(d.slice(8))}
                    </Text>
                    <Text
                      style={{
                        fontSize: 8,
                        color:
                          d === day
                            ? "white"
                            : dotKind === "preview"
                              ? "#d99216"
                              : role.나.color,
                      }}
                    >
                      {dotKind === "saved"
                        ? "●"
                        : dotKind === "preview"
                          ? "◦"
                          : " "}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={s.sub}>{day} 일정</Text>
            {tab !== "상대" && (
              <>
                {items
                  .filter(
                    (i) =>
                      !overlaidSelfIds.has(i.id) && visibleOn(i.body, day),
                  )
                  .sort((a, b) => a.body.start.localeCompare(b.body.start))
                  .map(row)}
                {selfDayPreviews.map((p) => (
                  <PreviewCard
                    key={p.previewId}
                    preview={p}
                    onEdit={(target) =>
                      openEditor(
                        { ...target.draft, previewId: target.previewId },
                        true,
                      )
                    }
                    onRemove={removePreview}
                  />
                ))}
              </>
            )}
            {tab === "나" ? (
              <>
                <View style={s.row}>
                  <Btn text="+ 추가" chosen onPress={() => setAdding(true)} />
                  {Platform.OS !== "web" && (
                    <Btn text="근무표 등록" onPress={() => setRoster(true)} />
                  )}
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
                authority={partnerAuthority}
                previews={activePreviews}
                onOpenCreate={(target) =>
                  openEditor(createEventDraft(day, target))
                }
                onEditPartnerItem={(partnerItem, itemPeerId) => {
                  const partnerDraft = draftFromPartnerItem(
                    partnerItem,
                    new Date(),
                    itemPeerId || peerId,
                  );
                  if (
                    partnerDraft &&
                    !shouldRevokeOpenEditor(partnerDraft, partnerAccess)
                  ) {
                    openEditor(partnerDraft, true);
                  }
                }}
                onEditAppointment={(appt) =>
                  openEditor(draftFromAppointment(appt), true)
                }
                onEditPreview={(target) => {
                  if (isPartnerOriginPreview(target)) {
                    const originId = target.originId ?? target.draft.id;
                    const originPeer =
                      target.originPeerId ?? target.draft.partnerPeerId;
                    if (
                      !hasPartnerDetailAccess(
                        originId,
                        originPeer,
                        partnerAccess,
                      )
                    ) {
                      removePreview(target.previewId);
                      return;
                    }
                  }
                  openEditor(
                    {
                      ...lockPartnerOriginDraft(target.draft),
                      previewId: target.previewId,
                    },
                    true,
                  );
                }}
                onDeletePreview={removePreview}
              />
            )}
          </>
        )}
      </ScrollView>

      {adding && (
        <AddRecordSheet
          onClose={() => setAdding(false)}
          onSelect={(kind) => {
            setAdding(false);
            openEditor(draftFromEntry(fresh(day, kind)));
          }}
        />
      )}
      {editorSession && (
        <Editor
          key={editorSession.key}
          initialDraft={editorSession.draft}
          baselineDraft={editorSession.baselineDraft}
          isEditing={editorSession.isEditing}
          canPersistShared={canPersistShared}
          suspended={
            Boolean(partnerAccess.suspended) &&
            isPartnerOriginDraft(editorSession.draft)
          }
          asModal
          wrapModalContent={(node) => (
            <SafeAreaProvider>
              <SafeAreaView style={{ flex: 1, backgroundColor: "#ffffff" }}>
                {node}
              </SafeAreaView>
            </SafeAreaProvider>
          )}
          onDraftChange={handleEditorDraftChange}
          onSubmitDraft={handleEditorSubmit}
          close={closeActiveEditor}
        />
      )}
    </SafeAreaView>
  );
}
