import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { dates, ymd, type Entry, type Kind } from "../../shared/domain";
import {
  HOURS,
  KIND_OPTIONS,
  MINUTES,
  PASTEL_COLORS,
  REMINDER_OPTIONS,
  REPEAT_OPTIONS,
  TIME_PICKER_ITEM_HEIGHT,
  TIME_PICKER_VERTICAL_PADDING,
  TIME_PICKER_VIEWPORT_HEIGHT,
  VISIBILITY_OPTIONS,
  classifyDraftPersistence,
  createEventDraft,
  defaultTimeRange,
  draftFromEntry,
  draftToEntry,
  formatKoreanDate,
  formatKoreanMeridiem,
  isDraftDirty,
  isTitleBlank,
  kindLabel,
  lockPartnerOriginDraft,
  normalizeDraftTargetChange,
  pastelMeta,
  reminderLabel,
  repeatLabel,
  timePickerCenterOffset,
  validateDraftRange,
  validateEventDraft,
  visibilityLabel,
  type EditorSubmitResult,
  type EventDraft,
  type PastelColorKey,
  type ReminderOption,
} from "../../features/records/eventDraft";
import { c, role, type RoleKey } from "../../shared/ui";

type SheetKind =
  | null
  | "startDate"
  | "endDate"
  | "startTime"
  | "endTime"
  | "repeat"
  | "reminder"
  | "visibility"
  | "discard";

export type EditorProps = {
  initial?: Entry;
  initialDraft?: EventDraft;
  baselineDraft?: EventDraft;
  defaultTarget?: RoleKey;
  isEditing?: boolean;
  canPersistShared?: boolean;
  suspended?: boolean;
  asModal?: boolean;
  wrapModalContent?: (content: ReactNode) => ReactNode;
  now?: Date;
  save?: (entry: Entry) => void;
  onDraftChange?: (draft: EventDraft) => void;
  onSubmitDraft?: (result: EditorSubmitResult) => void | Promise<void>;
  close?: () => void;
};

const STROKE = "#5c6078";

function IconClose() {
  return (
    <View style={ic.box}>
      <View style={[ic.crossBar, { transform: [{ rotate: "45deg" }] }]} />
      <View style={[ic.crossBar, { transform: [{ rotate: "-45deg" }] }]} />
    </View>
  );
}

function IconChevron({
  direction = "right",
  color = "#9498ad",
  size = 8,
}: {
  direction?: "left" | "right";
  color?: string;
  size?: number;
}) {
  const deg = direction === "left" ? "-135deg" : "45deg";
  return (
    <View style={ic.chevronWrap}>
      <View
        style={{
          width: size,
          height: size,
          borderTopWidth: 1.6,
          borderRightWidth: 1.6,
          borderColor: color,
          transform: [{ rotate: deg }],
        }}
      />
    </View>
  );
}

function IconCheck({
  color = c.accent,
  compact = false,
}: {
  color?: string;
  compact?: boolean;
}) {
  return (
    <View style={ic.box}>
      <View
        style={{
          width: compact ? 5 : 6,
          height: compact ? 9 : 11,
          borderRightWidth: 2,
          borderBottomWidth: 2,
          borderColor: color,
          transform: [{ rotate: "45deg" }, { translateY: -1 }],
        }}
      />
    </View>
  );
}

function IconClock() {
  return (
    <View style={ic.box}>
      <View style={ic.clockRing}>
        <View style={ic.clockHour} />
        <View style={ic.clockMin} />
      </View>
    </View>
  );
}

function IconRepeat() {
  return (
    <View style={ic.box}>
      <View style={ic.repeatLoop} />
      <View style={ic.repeatArrowTop} />
      <View style={ic.repeatArrowBottom} />
    </View>
  );
}

function IconBell() {
  return (
    <View style={ic.box}>
      <View style={ic.bellDome} />
      <View style={ic.bellRim} />
      <View style={ic.bellClapper} />
    </View>
  );
}

function IconPalette({ swatch }: { swatch?: string }) {
  return (
    <View style={ic.box}>
      <View
        style={[
          ic.paletteOuter,
          swatch ? { borderColor: swatch, backgroundColor: swatch } : null,
        ]}
      >
        {!swatch && (
          <>
            <View style={[ic.paletteDot, { top: 3, left: 4 }]} />
            <View style={[ic.paletteDot, { top: 3, right: 3 }]} />
            <View style={[ic.paletteDot, { bottom: 3, left: 6 }]} />
          </>
        )}
      </View>
    </View>
  );
}

function IconPin() {
  return (
    <View style={ic.box}>
      <View style={ic.pinBody}>
        <View style={ic.pinHole} />
      </View>
    </View>
  );
}

function IconNote() {
  return (
    <View style={ic.box}>
      <View style={ic.notePage}>
        <View style={[ic.noteLine, { width: 8 }]} />
        <View style={[ic.noteLine, { width: 5 }]} />
      </View>
    </View>
  );
}

function IconLock() {
  return (
    <View style={ic.box}>
      <View style={ic.lockArch} />
      <View style={ic.lockBody} />
    </View>
  );
}

type WebFocusableNode = {
  focus?: () => void;
  scrollIntoView?: (options?: { block?: string }) => void;
  textContent?: string | null;
};

type WebKeyDownEvent = {
  key: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
};

const WEB_FOCUS_CLOSE_STYLE = {
  backgroundColor: "#eef0fb",
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineColor: c.accent,
  outlineOffset: -2,
} as object;

const WEB_FOCUS_OPTION_STYLE = {
  backgroundColor: "#eef0fb",
  borderRadius: 10,
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineColor: c.accent,
  outlineOffset: -2,
} as object;

function AddRecordSheetBody({
  onSelect,
  onClose,
}: {
  onSelect: (kind: Kind) => void;
  onClose: () => void;
}) {
  const isWeb = Platform.OS === "web";
  const closeBtnRef = useRef<ComponentRef<typeof Pressable>>(null);
  const optionRefs = useRef<(ComponentRef<typeof Pressable> | null)[]>([]);
  const onCloseRef = useRef(onClose);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isWeb || typeof document === "undefined") return;
    const doc = document;
    const prevActive = doc.activeElement as unknown as WebFocusableNode | null;
    const isBodyOrRoot =
      !prevActive ||
      (prevActive as unknown) === doc.body ||
      (prevActive as unknown) === doc.documentElement;
    let triggerEl: WebFocusableNode | null = isBodyOrRoot ? null : prevActive;
    if (!triggerEl && typeof doc.querySelectorAll === "function") {
      const candidates = Array.from(
        doc.querySelectorAll('[role="button"], button'),
      ) as unknown as WebFocusableNode[];
      triggerEl =
        candidates.find((el) => el.textContent?.trim() === "+ 추가") ?? null;
    }

    const closeNode = closeBtnRef.current as unknown as WebFocusableNode | null;
    closeNode?.focus?.();

    const handleKeyDown = (rawEvent: Event) => {
      const ev = rawEvent as unknown as WebKeyDownEvent;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (ev.key === "Tab" && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
        const nodes = [
          closeBtnRef.current,
          ...KIND_OPTIONS.map((_, idx) => optionRefs.current[idx]),
        ].filter((n): n is ComponentRef<typeof Pressable> =>
          Boolean(
            n &&
              typeof (n as unknown as WebFocusableNode).focus === "function",
          ),
        ) as unknown as WebFocusableNode[];
        if (!nodes.length) return;
        ev.preventDefault();
        const active = doc.activeElement as unknown as WebFocusableNode | null;
        const idx = active ? nodes.indexOf(active) : -1;
        const nextIdx = ev.shiftKey
          ? idx <= 0
            ? nodes.length - 1
            : idx - 1
          : idx === -1 || idx >= nodes.length - 1
            ? 0
            : idx + 1;
        const nextNode = nodes[nextIdx];
        nextNode.focus?.();
        nextNode.scrollIntoView?.({ block: "nearest" });
      }
    };

    doc.addEventListener("keydown", handleKeyDown);
    return () => {
      doc.removeEventListener("keydown", handleKeyDown);
      if (
        triggerEl &&
        typeof triggerEl.focus === "function" &&
        (typeof doc.contains !== "function" ||
          doc.contains(triggerEl as unknown as Node)) &&
        (doc.activeElement as unknown) !== (triggerEl as unknown)
      ) {
        triggerEl.focus();
      }
    };
  }, [isWeb]);

  return (
    <View style={st.sheetOverlay} accessibilityViewIsModal>
      <Pressable
        accessibilityRole={isWeb ? undefined : "button"}
        accessibilityLabel="시트 닫기"
        {...(isWeb
          ? ({ tabIndex: null, "aria-hidden": true } as object)
          : null)}
        style={st.sheetBackdrop}
        onPress={onClose}
      />
      <View style={[st.sheetCard, isWeb ? st.sheetCardWeb : null]}>
        <View style={st.sheetGrabber} />
        <View style={st.pickerHeader}>
          <Text accessibilityRole="header" style={st.sheetTitle}>
            기록 추가
          </Text>
          <Pressable
            ref={closeBtnRef}
            accessibilityRole="button"
            accessibilityLabel="닫기"
            onPress={onClose}
            onFocus={isWeb ? () => setFocusedId("close") : undefined}
            onBlur={
              isWeb
                ? () => setFocusedId((prev) => (prev === "close" ? null : prev))
                : undefined
            }
            style={[
              st.closeBtn,
              isWeb && focusedId === "close" ? WEB_FOCUS_CLOSE_STYLE : null,
            ]}
          >
            <IconClose />
          </Pressable>
        </View>
        <ScrollView>
          {KIND_OPTIONS.map(({ value, label }, idx) => (
            <Pressable
              key={value}
              ref={(node) => {
                optionRefs.current[idx] = node;
              }}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => onSelect(value)}
              onFocus={isWeb ? () => setFocusedId(value) : undefined}
              onBlur={
                isWeb
                  ? () => setFocusedId((prev) => (prev === value ? null : prev))
                  : undefined
              }
              style={[
                st.sheetOption,
                isWeb && focusedId === value ? WEB_FOCUS_OPTION_STYLE : null,
              ]}
            >
              <Text style={st.sheetOptionLabel}>{label}</Text>
              <IconChevron />
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

export function AddRecordSheet({
  onSelect,
  onClose,
}: {
  onSelect: (kind: Kind) => void;
  onClose: () => void;
}) {
  const body = <AddRecordSheetBody onSelect={onSelect} onClose={onClose} />;
  if (Platform.OS !== "web") return body;
  return (
    <Modal
      visible
      transparent
      animationType="none"
      accessibilityLabel="기록 추가"
      onRequestClose={onClose}
    >
      {body}
    </Modal>
  );
}

export function Editor({
  initial,
  initialDraft,
  baselineDraft,
  defaultTarget = "나",
  isEditing = false,
  canPersistShared = false,
  suspended = false,
  asModal = false,
  wrapModalContent,
  now,
  save,
  onDraftChange,
  onSubmitDraft,
  close = () => {},
}: EditorProps) {
  const initialFormDraft = useMemo<EventDraft>(() => {
    if (initialDraft) return lockPartnerOriginDraft(initialDraft);
    if (initial) {
      return draftFromEntry(initial, {
        id: isEditing ? "editing" : undefined,
        now,
        defaultTarget,
      });
    }
    return createEventDraft(ymd(now ?? new Date()), defaultTarget, now);
  }, [initialDraft, initial, isEditing, now, defaultTarget]);

  const baseline = useMemo<EventDraft>(() => {
    if (baselineDraft) return lockPartnerOriginDraft(baselineDraft);
    return initialFormDraft;
  }, [baselineDraft, initialFormDraft]);

  const [draft, setDraft] = useState<EventDraft>(initialFormDraft);
  const draftRef = useRef<EventDraft>(initialFormDraft);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [pickerMonth, setPickerMonth] = useState(() =>
    initialFormDraft.startDate.slice(0, 7),
  );
  const [timeOpen, setTimeOpen] = useState(() => ({
    seq: 0,
    hourIndex: 9,
    minuteIndex: 0,
    hourOffset: timePickerCenterOffset(9, HOURS.length),
    minuteOffset: timePickerCenterOffset(0, MINUTES.length),
  }));
  const [descContentHeight, setDescContentHeight] = useState(44);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const hourScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const minuteScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const userScrolledRef = useRef({ hour: false, minute: false });

  const editingExisting = Boolean(
    isEditing || baseline.id || baseline.previewId,
  );
  const isPartnerOrigin = draft.source === "partner";
  const isEventLike = draft.kind === "event" || draft.kind === "shift";
  const isTimedKind = isEventLike || draft.kind === "code";

  const update = (patch: Partial<EventDraft>) => {
    setSubmitError("");
    const prev = draftRef.current;
    const raw = { ...prev, ...patch };
    const next = prev.source === "partner" ? lockPartnerOriginDraft(raw) : raw;
    draftRef.current = next;
    setDraft(next);
    onDraftChange?.(next);
  };

  const dirty = isDraftDirty(baseline, draft);
  const blankTitle = isTitleBlank(draft);
  const rangeError = validateDraftRange(draft);
  const persistence = classifyDraftPersistence(draft, { canPersistShared });
  const chosenColor = pastelMeta(draft.color);

  const lineCount = Math.max(1, draft.description.split("\n").length);
  const descriptionHeight = Math.max(
    44,
    descContentHeight,
    lineCount * 22 + 16,
  );

  function requestClose() {
    if (dirty) {
      setSheet("discard");
      return;
    }
    close();
  }

  // Modal 닫기 요청(웹 Escape, Android 뒤로가기): 열린 하위 시트를 먼저 닫고,
  // 시트가 없을 때만 변경사항 폐기 확인을 포함한 requestClose로 넘긴다.
  function handleModalRequestClose() {
    if (sheet !== null) {
      setSheet(null);
      return;
    }
    requestClose();
  }

  function openDateSheet(which: "startDate" | "endDate") {
    const current = draft[which];
    setPickerMonth(current.slice(0, 7));
    setSheet(which);
  }

  function openTimeSheet(which: "startTime" | "endTime") {
    const current = draft[which] || "09:00";
    const hIdx = Math.max(0, HOURS.indexOf(current.slice(0, 2)));
    const mIdx = Math.max(0, MINUTES.indexOf(current.slice(3, 5)));
    userScrolledRef.current = { hour: false, minute: false };
    setTimeOpen((prev) => ({
      seq: prev.seq + 1,
      hourIndex: hIdx,
      minuteIndex: mIdx,
      hourOffset: timePickerCenterOffset(hIdx, HOURS.length),
      minuteOffset: timePickerCenterOffset(mIdx, MINUTES.length),
    }));
    setSheet(which);
  }

  function toggleAllDay(nextAllDay: boolean) {
    if (!nextAllDay && (!draft.startTime || !draft.endTime)) {
      const fallback = defaultTimeRange(draft.startDate, now);
      update({
        allDay: false,
        startTime: fallback.startTime,
        endTime: fallback.endTime,
        endDate:
          draft.endDate < draft.startDate ? fallback.endDate : draft.endDate,
      });
      return;
    }
    update({ allDay: nextAllDay });
  }


  async function handleSubmit() {
    if (suspended || blankTitle || submitting) return;
    const normalized = normalizeDraftTargetChange(draft);
    const err = validateEventDraft(normalized);
    if (err) {
      setSubmitError(err);
      return;
    }
    setSubmitError("");
    const submitPersistence = classifyDraftPersistence(normalized, {
      canPersistShared,
    });

    if (submitPersistence.mode === "session-preview") {
      if (onSubmitDraft) {
        setSubmitting(true);
        try {
          await onSubmitDraft({
            mode: "session-preview",
            draft: {
              ...normalized,
              title:
                normalized.kind === "journal"
                  ? "하루 기록"
                  : normalized.title.trim(),
            },
            reason: submitPersistence.notice,
            unsupportedFields: submitPersistence.unsupportedFields,
          });
        } finally {
          setSubmitting(false);
        }
      }
      return;
    }

    if (submitPersistence.mode === "shared-appointment") {
      if (onSubmitDraft) {
        setSubmitting(true);
        try {
          await onSubmitDraft({
            mode: "shared-appointment",
            id:
              normalized.source === "appointment" ? normalized.id : undefined,
            appointment: {
              day: normalized.startDate,
              title: normalized.title.trim(),
            },
            draft: { ...normalized, title: normalized.title.trim() },
          });
        } finally {
          setSubmitting(false);
        }
      }
      return;
    }

    const entry = draftToEntry(normalized);
    if (onSubmitDraft) {
      setSubmitting(true);
      try {
        await onSubmitDraft({
          mode: "self-entry",
          id: normalized.source === "self" ? normalized.id : undefined,
          entry,
          draft: normalized,
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }
    save?.(entry);
  }

  const headerTitle =
    draft.kind === "event"
      ? editingExisting
        ? "일정 수정"
        : "일정 만들기"
      : editingExisting
        ? `${kindLabel(draft.kind)} 수정`
        : `${kindLabel(draft.kind)} 만들기`;

  const ctaLabel = submitting
    ? "반영 중…"
    : persistence.nonPersistent
      ? "미리보기로 반영"
      : editingExisting
        ? "변경사항 저장"
        : draft.kind === "event"
          ? "일정 만들기"
          : `${kindLabel(draft.kind)} 저장`;

  const activeTimeField =
    sheet === "startTime" || sheet === "endTime" ? sheet : null;
  const activeTimeValue = activeTimeField ? draft[activeTimeField] : "09:00";
  const activeHour = activeTimeValue.slice(0, 2) || "09";
  const activeMinute = activeTimeValue.slice(3, 5) || "00";

  const activeDateField =
    sheet === "startDate" || sheet === "endDate" ? sheet : null;
  const activeDateValue = activeDateField
    ? draft[activeDateField]
    : draft.startDate;
  const monthDates = dates(pickerMonth);
  const firstWeekday = new Date(monthDates[0] + "T12:00:00").getDay();

  function shiftPickerMonth(delta: number) {
    const d = new Date(pickerMonth + "-01T12:00:00");
    d.setMonth(d.getMonth() + delta);
    setPickerMonth(ymd(d).slice(0, 7));
  }

  const content = (
    <View style={st.root}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={st.flex}
      >
        <View style={st.header}>
          <View style={st.headerSide}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="닫기"
              hitSlop={10}
              onPress={requestClose}
              style={st.closeBtn}
            >
              <IconClose />
            </Pressable>
          </View>
          <Text numberOfLines={1} style={st.headerTitle}>
            {headerTitle}
          </Text>
          <View style={st.headerSide} />
        </View>

        <ScrollView
          style={st.flex}
          contentContainerStyle={st.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {draft.kind !== "journal" && (
            <View style={st.titleSection}>
              <View style={st.titleRow}>
                {chosenColor.hex ? (
                  <View
                    style={[
                      st.titleColorDot,
                      { backgroundColor: chosenColor.hex },
                    ]}
                  />
                ) : null}
                <TextInput
                  accessibilityLabel={
                    draft.kind === "code" ? "근무 코드" : "일정 제목"
                  }
                  placeholder={
                    draft.kind === "code"
                      ? "근무 코드 (예: N)"
                      : "일정을 입력하세요"
                  }
                  placeholderTextColor="#a2a6b8"
                  value={draft.title}
                  onChangeText={(title) => update({ title })}
                  style={[
                    st.titleInput,
                    Platform.OS === "web"
                      ? ({ outlineStyle: "none" } as object)
                      : null,
                  ]}
                />
              </View>
            </View>
          )}

          {isEventLike && (
            <View
              style={st.roleBar}
              accessibilityRole="radiogroup"
              accessibilityLabel="일정 주체 선택"
            >
              {(["나", "상대", "우리"] as const).map((who) => {
                const selected = draft.target === who;
                const lockedOut = isPartnerOrigin && who !== "상대";
                return (
                  <Pressable
                    key={who}
                    accessibilityRole="button"
                    accessibilityLabel={`${who} 일정`}
                    accessibilityState={{ selected, disabled: lockedOut }}
                    disabled={lockedOut}
                    onPress={() => {
                      if (!lockedOut) update({ target: who });
                    }}
                    style={[
                      st.rolePill,
                      selected
                        ? {
                            backgroundColor: role[who].color,
                            borderColor: role[who].color,
                          }
                        : {
                            backgroundColor: "#f3f4f8",
                            borderColor: "#eceef4",
                          },
                      lockedOut ? st.rolePillDisabled : null,
                    ]}
                  >
                    {!selected && (
                      <View
                        style={[
                          st.roleDot,
                          { backgroundColor: role[who].color },
                        ]}
                      />
                    )}
                    <Text
                      style={[
                        st.rolePillText,
                        { color: selected ? "#ffffff" : c.muted },
                      ]}
                    >
                      {who}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={st.divider} />

          {isTimedKind ? (
            <View style={st.timeSection}>
              <View style={st.rowItem}>
                <IconClock />
                <Text style={st.rowLabel}>
                  {draft.kind === "code" ? "종일 (시간 없음)" : "종일"}
                </Text>
                <Switch
                  accessibilityLabel="종일"
                  value={draft.allDay}
                  onValueChange={toggleAllDay}
                  trackColor={{
                    false: "#e2e4ee",
                    true: role[draft.target].color,
                  }}
                  thumbColor="#ffffff"
                />
              </View>

              {draft.kind === "code" ? (
                !draft.allDay && (
                  <View style={st.symmetricRow}>
                    <View style={st.symmetricCol}>
                      <Text style={st.dateCaption}>시작</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="시작 시간 선택"
                        onPress={() => openTimeSheet("startTime")}
                      >
                        <Text style={st.largeTime}>{draft.startTime}</Text>
                      </Pressable>
                    </View>
                    <View style={st.symmetricChevron}>
                      <IconChevron direction="right" size={10} />
                    </View>
                    <View style={st.symmetricCol}>
                      <Text
                        style={[
                          st.dateCaption,
                          rangeError ? st.invalidText : null,
                        ]}
                      >
                        종료
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="종료 시간 선택"
                        onPress={() => openTimeSheet("endTime")}
                      >
                        <Text
                          style={[
                            st.largeTime,
                            rangeError ? st.invalidText : null,
                          ]}
                        >
                          {draft.endTime}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                )
              ) : (
                <View style={st.symmetricRow}>
                  <View style={st.symmetricCol}>
                    <Text style={st.dateCaption}>시작</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="시작 날짜 선택"
                      onPress={() => openDateSheet("startDate")}
                      style={st.dateTouch}
                    >
                      <Text
                        style={[
                          st.dateText,
                          draft.allDay ? st.dateTextAllDay : null,
                        ]}
                      >
                        {formatKoreanDate(draft.startDate)}
                      </Text>
                    </Pressable>
                    {!draft.allDay && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="시작 시간 선택"
                        onPress={() => openTimeSheet("startTime")}
                        style={st.timeTouch}
                      >
                        <Text style={st.largeTime}>{draft.startTime}</Text>
                      </Pressable>
                    )}
                  </View>

                  <View style={st.symmetricChevron}>
                    <IconChevron direction="right" size={10} />
                  </View>

                  <View style={st.symmetricCol}>
                    <Text
                      style={[
                        st.dateCaption,
                        rangeError ? st.invalidText : null,
                      ]}
                    >
                      종료
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="종료 날짜 선택"
                      onPress={() => openDateSheet("endDate")}
                      style={st.dateTouch}
                    >
                      <Text
                        style={[
                          st.dateText,
                          draft.allDay ? st.dateTextAllDay : null,
                          rangeError ? st.invalidText : null,
                        ]}
                      >
                        {formatKoreanDate(draft.endDate)}
                      </Text>
                    </Pressable>
                    {!draft.allDay && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="종료 시간 선택"
                        onPress={() => openTimeSheet("endTime")}
                        style={st.timeTouch}
                      >
                        <Text
                          style={[
                            st.largeTime,
                            rangeError ? st.invalidText : null,
                          ]}
                        >
                          {draft.endTime}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              )}

              {!!(rangeError || submitError) && (
                <Text accessibilityRole="alert" style={st.rangeErrorText}>
                  {submitError || rangeError}
                </Text>
              )}
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="날짜 선택"
              onPress={() => openDateSheet("startDate")}
              style={st.rowItem}
            >
              <IconClock />
              <Text style={st.rowLabel}>
                {draft.kind === "todo"
                  ? "기한"
                  : draft.kind === "countdown"
                    ? "기준일"
                    : "날짜"}
              </Text>
              <Text style={[st.rowValue, st.rowValueActive]}>
                {formatKoreanDate(draft.startDate)}
              </Text>
              <IconChevron direction="right" />
            </Pressable>
          )}

          {draft.kind === "journal" && (
            <>
              <View style={st.divider} />
              <View style={st.journalBlock}>
                <Text style={st.journalHeading}>하루 기분</Text>
                <View style={st.chipRow}>
                  {["😊 좋음", "😐 보통", "😢 힘듦"].map((m) => {
                    const selected = draft.mood === m;
                    return (
                      <Pressable
                        key={m}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() =>
                          update({ mood: selected ? undefined : m })
                        }
                        style={[
                          st.journalChip,
                          selected ? st.journalChipActive : null,
                        ]}
                      >
                        <Text
                          style={[
                            st.journalChipText,
                            selected ? st.journalChipTextActive : null,
                          ]}
                        >
                          {m}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={[st.journalHeading, { marginTop: 8 }]}>
                  근무 강도
                </Text>
                <View style={st.chipRow}>
                  {["🟢 가벼움", "🟡 보통", "🔴 바쁨"].map((level) => {
                    const selected = draft.intensity === level;
                    return (
                      <Pressable
                        key={level}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() =>
                          update({ intensity: selected ? undefined : level })
                        }
                        style={[
                          st.journalChip,
                          selected ? st.journalChipActive : null,
                        ]}
                      >
                        <Text
                          style={[
                            st.journalChipText,
                            selected ? st.journalChipTextActive : null,
                          ]}
                        >
                          {level}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          )}

          {isEventLike && (
            <>
              <View style={st.divider} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="반복 설정"
                onPress={() => setSheet("repeat")}
                style={st.rowItem}
              >
                <IconRepeat />
                <Text style={st.rowLabel}>반복</Text>
                <Text
                  style={[
                    st.rowValue,
                    draft.repeat !== "none" ? st.rowValueActive : null,
                  ]}
                >
                  {repeatLabel(draft.repeat)}
                </Text>
                <IconChevron direction="right" />
              </Pressable>

              <View style={st.divider} />
              <View style={st.rowItem}>
                <IconPin />
                <TextInput
                  accessibilityLabel="장소"
                  placeholder="장소"
                  placeholderTextColor="#999db0"
                  value={draft.place}
                  onChangeText={(place) => update({ place })}
                  returnKeyType="next"
                  style={[
                    st.inlineInput,
                    Platform.OS === "web"
                      ? ({ outlineStyle: "none" } as object)
                      : null,
                  ]}
                />
              </View>

              <View style={st.divider} />
              <View style={[st.rowItem, st.descRow]}>
                <View style={st.descIconWrap}>
                  <IconNote />
                </View>
                <TextInput
                  accessibilityLabel="설명"
                  placeholder="설명"
                  placeholderTextColor="#999db0"
                  multiline
                  scrollEnabled={false}
                  textAlignVertical="top"
                  value={draft.description}
                  onChangeText={(description) => update({ description })}
                  onContentSizeChange={(ev) =>
                    setDescContentHeight(
                      Math.max(
                        44,
                        Math.ceil(ev.nativeEvent.contentSize.height),
                      ),
                    )
                  }
                  style={[
                    st.descInput,
                    { minHeight: descriptionHeight },
                    Platform.OS === "web"
                      ? ({ outlineStyle: "none" } as object)
                      : null,
                  ]}
                />
              </View>

              <View style={st.divider} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="알림 설정"
                onPress={() => setSheet("reminder")}
                style={st.rowItem}
              >
                <IconBell />
                <Text style={st.rowLabel}>알림</Text>
                <Text
                  style={[
                    st.rowValue,
                    draft.reminder !== "none" ? st.rowValueActive : null,
                  ]}
                >
                  {reminderLabel(draft.reminder)}
                </Text>
                <IconChevron direction="right" />
              </Pressable>

              <View style={st.divider} />
              <View style={st.colorBlock}>
                <View style={st.colorHeaderRow}>
                  <IconPalette swatch={chosenColor.hex || undefined} />
                  <Text style={st.rowLabel}>색상</Text>
                  <Text
                    style={[
                      st.rowValue,
                      draft.color !== "none" ? st.rowValueActive : null,
                    ]}
                  >
                    {chosenColor.label}
                  </Text>
                </View>
                <View
                  style={st.swatchRow}
                  accessibilityRole="radiogroup"
                  accessibilityLabel="색상 팔레트"
                >
                  {PASTEL_COLORS.map((opt) => {
                    const selected = draft.color === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        accessibilityRole="button"
                        accessibilityLabel={`색상 ${opt.label}`}
                        accessibilityState={{ selected }}
                        hitSlop={4}
                        onPress={() =>
                          update({ color: opt.value as PastelColorKey })
                        }
                        style={[
                          st.swatchRing,
                          selected ? st.swatchRingSelected : null,
                        ]}
                      >
                        <View
                          style={[
                            st.swatchCircle,
                            opt.hex
                              ? {
                                  backgroundColor: opt.hex,
                                  borderColor: "rgba(27, 27, 45, 0.1)",
                                }
                              : st.swatchCircleNone,
                          ]}
                        >
                          {opt.value === "none" && !selected ? (
                            <View style={st.swatchSlash} />
                          ) : null}
                          {selected ? (
                            <IconCheck color={c.ink} compact />
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {draft.target === "나" && !isPartnerOrigin && (
                <>
                  <View style={st.divider} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="공개 범위 설정"
                    onPress={() => setSheet("visibility")}
                    style={st.rowItem}
                  >
                    <IconLock />
                    <Text style={st.rowLabel}>공개 범위</Text>
                    <Text
                      style={[
                        st.rowValue,
                        draft.visibility !== "private"
                          ? st.rowValueActive
                          : null,
                      ]}
                    >
                      {visibilityLabel(draft.visibility)}
                    </Text>
                    <IconChevron direction="right" />
                  </Pressable>
                </>
              )}
            </>
          )}

          <View style={st.divider} />

          {persistence.nonPersistent && (
            <View accessibilityRole="summary" style={st.previewNotice}>
              <Text style={st.previewNoticeBody}>{persistence.notice}</Text>
            </View>
          )}
        </ScrollView>

        <View style={st.footer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}
            accessibilityState={{ disabled: blankTitle || submitting }}
            disabled={blankTitle || submitting}
            onPress={() => void handleSubmit()}
            style={[
              st.ctaBtn,
              blankTitle || submitting
                ? st.ctaBtnDisabled
                : persistence.nonPersistent
                  ? { backgroundColor: role[draft.target].color }
                  : { backgroundColor: c.accent },
            ]}
          >
            <Text
              style={[
                st.ctaBtnText,
                blankTitle || submitting ? st.ctaBtnTextDisabled : null,
              ]}
            >
              {ctaLabel}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {sheet !== null && (
        <View style={st.sheetOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="시트 닫기"
            style={st.sheetBackdrop}
            onPress={() => setSheet(null)}
          />
          <View style={st.sheetCard}>
            <View style={st.sheetGrabber} />

            {sheet === "repeat" && (
              <>
                <Text style={st.sheetTitle}>반복</Text>
                {REPEAT_OPTIONS.map((opt) => {
                  const selected = draft.repeat === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        update({ repeat: opt.value });
                        setSheet(null);
                      }}
                      style={st.sheetOption}
                    >
                      <Text
                        style={[
                          st.sheetOptionLabel,
                          selected ? st.sheetOptionSelected : null,
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {selected && <IconCheck />}
                    </Pressable>
                  );
                })}
              </>
            )}

            {sheet === "reminder" && (
              <>
                <Text style={st.sheetTitle}>알림</Text>
                {REMINDER_OPTIONS.map((opt) => {
                  const selected = draft.reminder === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        update({ reminder: opt.value as ReminderOption });
                        setSheet(null);
                      }}
                      style={st.sheetOption}
                    >
                      <Text
                        style={[
                          st.sheetOptionLabel,
                          selected ? st.sheetOptionSelected : null,
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {selected && <IconCheck />}
                    </Pressable>
                  );
                })}
              </>
            )}

            {sheet === "visibility" && (
              <>
                <Text style={st.sheetTitle}>공개 범위</Text>
                {VISIBILITY_OPTIONS.map((opt) => {
                  const selected = draft.visibility === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        update({ visibility: opt.value });
                        setSheet(null);
                      }}
                      style={st.sheetOption}
                    >
                      <View style={st.sheetOptionCol}>
                        <Text
                          style={[
                            st.sheetOptionLabel,
                            selected ? st.sheetOptionSelected : null,
                          ]}
                        >
                          {opt.label}
                        </Text>
                        <Text style={st.sheetSubtleTag}>{opt.detail}</Text>
                      </View>
                      {selected && <IconCheck />}
                    </Pressable>
                  );
                })}
              </>
            )}


            {activeDateField && (
              <>
                <View style={st.pickerHeader}>
                  <Text style={st.sheetTitle}>
                    {activeDateField === "startDate"
                      ? "시작 날짜"
                      : "종료 날짜"}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="오늘 날짜로 이동"
                    onPress={() => {
                      const todayStr = ymd(now ?? new Date());
                      setPickerMonth(todayStr.slice(0, 7));
                      update({ [activeDateField]: todayStr });
                      setSheet(null);
                    }}
                    style={st.todayChip}
                  >
                    <Text style={st.todayChipText}>오늘</Text>
                  </Pressable>
                </View>

                <View style={st.monthNavRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="이전 달"
                    onPress={() => shiftPickerMonth(-1)}
                    style={st.monthArrow}
                  >
                    <IconChevron direction="left" color={c.ink} />
                  </Pressable>
                  <Text style={st.monthNavLabel}>
                    {pickerMonth.slice(0, 4)}년{" "}
                    {Number(pickerMonth.slice(5, 7))}월
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="다음 달"
                    onPress={() => shiftPickerMonth(1)}
                    style={st.monthArrow}
                  >
                    <IconChevron direction="right" color={c.ink} />
                  </Pressable>
                </View>

                <View style={st.calGrid}>
                  {["일", "월", "화", "수", "목", "금", "토"].map((w) => (
                    <Text key={w} style={st.calWeekHeader}>
                      {w}
                    </Text>
                  ))}
                  {Array.from({ length: firstWeekday }, (_, idx) => (
                    <View key={"pad-" + idx} style={st.calCell} />
                  ))}
                  {monthDates.map((d) => {
                    const selected = d === activeDateValue;
                    return (
                      <Pressable
                        key={d}
                        accessibilityRole="button"
                        accessibilityLabel={`날짜 ${d}`}
                        accessibilityState={{ selected }}
                        onPress={() => {
                          update({ [activeDateField]: d });
                          setSheet(null);
                        }}
                        style={st.calCell}
                      >
                        <View
                          style={[
                            st.calDayCircle,
                            selected
                              ? { backgroundColor: role[draft.target].color }
                              : null,
                          ]}
                        >
                          <Text
                            style={[
                              st.calDayText,
                              selected ? st.calDayTextSelected : null,
                            ]}
                          >
                            {Number(d.slice(8, 10))}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}

            {activeTimeField && (
              <>
                <View style={st.pickerHeader}>
                  <View>
                    <Text style={st.sheetTitle}>
                      {activeTimeField === "startTime"
                        ? "시작 시간"
                        : "종료 시간"}
                    </Text>
                    <Text style={st.timePreviewSub}>
                      {activeTimeValue} ·{" "}
                      {formatKoreanMeridiem(activeTimeValue)}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="시간 선택 완료"
                    onPress={() => setSheet(null)}
                    style={[
                      st.timeDoneBtn,
                      { backgroundColor: role[draft.target].color },
                    ]}
                  >
                    <Text style={st.timeDoneText}>완료</Text>
                  </Pressable>
                </View>

                <View style={st.timeColumns}>
                  <View style={st.timeCol}>
                    <Text style={st.timeColHeader}>시</Text>
                    <View style={st.timeViewport}>
                      <View pointerEvents="none" style={st.timeCenterGuide} />
                      <ScrollView
                        key={`hour-${timeOpen.seq}`}
                        ref={hourScrollRef}
                        accessibilityLabel="시 목록"
                        style={st.timeScroll}
                        contentContainerStyle={st.timeScrollContent}
                        contentOffset={{ x: 0, y: timeOpen.hourOffset }}
                        showsVerticalScrollIndicator={false}
                        onLayout={(ev) => {
                          if (!userScrolledRef.current.hour) {
                            const h =
                              ev?.nativeEvent?.layout?.height ||
                              TIME_PICKER_VIEWPORT_HEIGHT;
                            hourScrollRef.current?.scrollTo?.({
                              y: timePickerCenterOffset(
                                timeOpen.hourIndex,
                                HOURS.length,
                                TIME_PICKER_ITEM_HEIGHT,
                                h,
                                TIME_PICKER_VERTICAL_PADDING,
                              ),
                              animated: false,
                            });
                          }
                        }}
                        onContentSizeChange={() => {
                          if (!userScrolledRef.current.hour) {
                            hourScrollRef.current?.scrollTo?.({
                              y: timeOpen.hourOffset,
                              animated: false,
                            });
                          }
                        }}
                        onScrollBeginDrag={() => {
                          userScrolledRef.current.hour = true;
                        }}
                      >
                        {HOURS.map((hh) => {
                          const selected = hh === activeHour;
                          return (
                            <Pressable
                              key={hh}
                              accessibilityRole="button"
                              accessibilityLabel={`${Number(hh)}시`}
                              accessibilityState={{ selected }}
                              onPress={() =>
                                update({
                                  [activeTimeField]: `${hh}:${activeMinute}`,
                                })
                              }
                              style={st.timeCell}
                            >
                              <View
                                style={[
                                  st.timeCellInner,
                                  selected ? st.timeCellActive : null,
                                ]}
                              >
                                <Text
                                  style={[
                                    st.timeCellText,
                                    selected ? st.timeCellTextActive : null,
                                  ]}
                                >
                                  {hh}시
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  </View>

                  <View style={st.timeCol}>
                    <Text style={st.timeColHeader}>분</Text>
                    <View style={st.timeViewport}>
                      <View pointerEvents="none" style={st.timeCenterGuide} />
                      <ScrollView
                        key={`minute-${timeOpen.seq}`}
                        ref={minuteScrollRef}
                        accessibilityLabel="분 목록"
                        style={st.timeScroll}
                        contentContainerStyle={st.timeScrollContent}
                        contentOffset={{ x: 0, y: timeOpen.minuteOffset }}
                        showsVerticalScrollIndicator={false}
                        onLayout={(ev) => {
                          if (!userScrolledRef.current.minute) {
                            const h =
                              ev?.nativeEvent?.layout?.height ||
                              TIME_PICKER_VIEWPORT_HEIGHT;
                            minuteScrollRef.current?.scrollTo?.({
                              y: timePickerCenterOffset(
                                timeOpen.minuteIndex,
                                MINUTES.length,
                                TIME_PICKER_ITEM_HEIGHT,
                                h,
                                TIME_PICKER_VERTICAL_PADDING,
                              ),
                              animated: false,
                            });
                          }
                        }}
                        onContentSizeChange={() => {
                          if (!userScrolledRef.current.minute) {
                            minuteScrollRef.current?.scrollTo?.({
                              y: timeOpen.minuteOffset,
                              animated: false,
                            });
                          }
                        }}
                        onScrollBeginDrag={() => {
                          userScrolledRef.current.minute = true;
                        }}
                      >
                        {MINUTES.map((mm) => {
                          const selected = mm === activeMinute;
                          return (
                            <Pressable
                              key={mm}
                              accessibilityRole="button"
                              accessibilityLabel={`${Number(mm)}분`}
                              accessibilityState={{ selected }}
                              onPress={() =>
                                update({
                                  [activeTimeField]: `${activeHour}:${mm}`,
                                })
                              }
                              style={st.timeCell}
                            >
                              <View
                                style={[
                                  st.timeCellInner,
                                  selected ? st.timeCellActive : null,
                                ]}
                              >
                                <Text
                                  style={[
                                    st.timeCellText,
                                    selected ? st.timeCellTextActive : null,
                                  ]}
                                >
                                  {mm}분
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  </View>
                </View>
              </>
            )}

            {sheet === "discard" && (
              <>
                <Text style={st.sheetTitle}>작성 중인 내용을 닫을까요?</Text>
                <Text style={st.discardBody}>
                  지금 닫으면 입력한 변경사항이 저장되지 않아요.
                </Text>
                <View style={st.discardActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="계속 작성"
                    onPress={() => setSheet(null)}
                    style={st.discardKeepBtn}
                  >
                    <Text style={st.discardKeepText}>계속 작성</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="변경사항 폐기"
                    onPress={() => {
                      setSheet(null);
                      close();
                    }}
                    style={st.discardLeaveBtn}
                  >
                    <Text style={st.discardLeaveText}>저장 안 함</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );

  if (suspended) return null;
  if (!asModal) return content;
  return (
    <Modal
      visible
      animationType={Platform.OS === "web" ? "none" : "slide"}
      presentationStyle="fullScreen"
      accessibilityLabel={editingExisting ? "기록 편집" : "새 기록"}
      onRequestClose={handleModalRequestClose}
    >
      {wrapModalContent ? wrapModalContent(content) : content}
    </Modal>
  );
}

export default Editor;

const ic = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  crossBar: {
    position: "absolute",
    width: 17,
    height: 1.8,
    borderRadius: 1,
    backgroundColor: c.ink,
  },
  chevronWrap: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  clockRing: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    borderWidth: 1.5,
    borderColor: STROKE,
    alignItems: "center",
    justifyContent: "center",
  },
  clockHour: {
    position: "absolute",
    width: 1.5,
    height: 4.5,
    backgroundColor: STROKE,
    top: 3,
    left: 6.2,
    borderRadius: 1,
  },
  clockMin: {
    position: "absolute",
    width: 4,
    height: 1.5,
    backgroundColor: STROKE,
    top: 6.2,
    left: 6.2,
    borderRadius: 1,
  },
  repeatLoop: {
    width: 15,
    height: 11,
    borderRadius: 3.5,
    borderWidth: 1.5,
    borderColor: STROKE,
  },
  repeatArrowTop: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 4.5,
    height: 4.5,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: STROKE,
    transform: [{ rotate: "45deg" }],
  },
  repeatArrowBottom: {
    position: "absolute",
    bottom: 3,
    left: 3,
    width: 4.5,
    height: 4.5,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: STROKE,
    transform: [{ rotate: "45deg" }],
  },
  bellDome: {
    width: 12,
    height: 10,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: STROKE,
  },
  bellRim: {
    width: 15,
    height: 1.5,
    backgroundColor: STROKE,
    borderRadius: 1,
  },
  bellClapper: {
    width: 4,
    height: 2,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: STROKE,
    marginTop: 1,
  },
  paletteOuter: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    borderWidth: 1.5,
    borderColor: STROKE,
  },
  paletteDot: {
    position: "absolute",
    width: 2.4,
    height: 2.4,
    borderRadius: 1.2,
    backgroundColor: STROKE,
  },
  pinBody: {
    width: 13,
    height: 13,
    borderTopLeftRadius: 6.5,
    borderTopRightRadius: 6.5,
    borderBottomLeftRadius: 6.5,
    borderBottomRightRadius: 1.5,
    borderWidth: 1.5,
    borderColor: STROKE,
    transform: [{ rotate: "45deg" }, { translateY: -1 }],
    alignItems: "center",
    justifyContent: "center",
  },
  pinHole: {
    width: 3.6,
    height: 3.6,
    borderRadius: 1.8,
    backgroundColor: STROKE,
  },
  notePage: {
    width: 14,
    height: 16,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: STROKE,
    paddingHorizontal: 2.5,
    justifyContent: "center",
    gap: 2.5,
  },
  noteLine: {
    height: 1.4,
    backgroundColor: STROKE,
    borderRadius: 1,
  },
  lockArch: {
    width: 8,
    height: 5,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: STROKE,
  },
  lockBody: {
    width: 13,
    height: 9,
    borderRadius: 2.5,
    borderWidth: 1.5,
    borderColor: STROKE,
  },
});

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  flex: {
    flex: 1,
  },
  header: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#eceef4",
    backgroundColor: "#ffffff",
  },
  headerSide: {
    width: 38,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    fontWeight: "600",
    color: c.ink,
    letterSpacing: -0.2,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
  },
  titleSection: {
    paddingVertical: 4,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  titleColorDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
  titleInput: {
    flex: 1,
    borderWidth: 0,
    fontSize: 23,
    fontWeight: "700",
    color: c.ink,
    paddingVertical: 8,
    paddingHorizontal: 0,
    letterSpacing: -0.4,
  },
  roleBar: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    marginBottom: 16,
  },
  rolePill: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  roleDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  rolePillText: {
    fontSize: 14.5,
    fontWeight: "700",
  },
  rolePillDisabled: {
    opacity: 0.4,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#e8eaf1",
  },
  timeSection: {
    paddingBottom: 12,
  },
  rowItem: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowLabel: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: "500",
    color: c.ink,
  },
  rowValue: {
    fontSize: 14.5,
    color: "#8e92a6",
  },
  rowValueActive: {
    color: c.ink,
    fontWeight: "500",
  },
  symmetricRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 34,
    paddingTop: 4,
    paddingBottom: 4,
  },
  symmetricCol: {
    flex: 1,
  },
  symmetricChevron: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  dateTouch: {
    paddingVertical: 3,
  },
  timeTouch: {
    paddingVertical: 2,
  },
  dateCaption: {
    fontSize: 12.5,
    fontWeight: "600",
    color: c.muted,
    marginBottom: 3,
  },
  dateText: {
    fontSize: 13.5,
    fontWeight: "500",
    color: c.muted,
    fontVariant: ["tabular-nums"],
  },
  dateTextAllDay: {
    fontSize: 15.5,
    fontWeight: "600",
    color: c.ink,
  },
  largeTime: {
    fontSize: 28,
    fontWeight: "700",
    color: c.ink,
    letterSpacing: -0.6,
    fontVariant: ["tabular-nums"],
  },
  invalidText: {
    color: "#c53030",
  },
  rangeErrorText: {
    paddingLeft: 34,
    marginTop: 6,
    fontSize: 13,
    fontWeight: "500",
    color: "#c53030",
  },
  colorBlock: {
    paddingTop: 12,
    paddingBottom: 14,
    gap: 10,
  },
  colorHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  swatchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 34,
  },
  swatchRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  swatchRingSelected: {
    borderColor: c.ink,
    backgroundColor: "#ffffff",
  },
  swatchCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  swatchCircleNone: {
    backgroundColor: "#f4f5f9",
    borderColor: "#c5c9d6",
  },
  swatchSlash: {
    width: 18,
    height: 1.5,
    backgroundColor: "#9aa0b4",
    transform: [{ rotate: "-45deg" }],
  },
  inlineInput: {
    flex: 1,
    borderWidth: 0,
    fontSize: 15.5,
    color: c.ink,
    paddingVertical: 12,
    paddingHorizontal: 0,
  },
  descRow: {
    alignItems: "flex-start",
    paddingVertical: 6,
  },
  descIconWrap: {
    paddingTop: 10,
  },
  descInput: {
    flex: 1,
    borderWidth: 0,
    fontSize: 15.5,
    lineHeight: 22,
    color: c.ink,
    paddingVertical: 8,
    paddingHorizontal: 0,
  },
  journalBlock: {
    paddingVertical: 14,
    gap: 10,
  },
  journalHeading: {
    fontSize: 14,
    fontWeight: "600",
    color: c.muted,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  journalChip: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: "#f3f4f8",
  },
  journalChipActive: {
    backgroundColor: c.accent,
  },
  journalChipText: {
    fontSize: 14,
    fontWeight: "600",
    color: c.ink,
  },
  journalChipTextActive: {
    color: "#ffffff",
  },
  previewNotice: {
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: "#f8f5ee",
    borderWidth: 1,
    borderColor: "#eadfc8",
  },
  previewNoticeBody: {
    fontSize: 13,
    lineHeight: 18.5,
    color: "#6d4c14",
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#eceef4",
    backgroundColor: "#ffffff",
  },
  ctaBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaBtnDisabled: {
    backgroundColor: "#e7e9f0",
  },
  ctaBtnText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
  },
  ctaBtnTextDisabled: {
    color: "#9aa0b4",
  },
  sheetOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "flex-end",
    zIndex: 40,
  },
  sheetBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(18, 20, 36, 0.36)",
  },
  sheetCard: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: "78%",
  },
  sheetCardWeb: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
  sheetGrabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#d9dce7",
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: c.ink,
    marginBottom: 10,
  },
  sheetOption: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#f0f1f6",
    paddingVertical: 8,
  },
  sheetOptionCol: {
    gap: 2,
  },
  sheetOptionLabel: {
    fontSize: 15.5,
    color: c.ink,
  },
  sheetOptionSelected: {
    fontWeight: "700",
    color: c.accent,
  },
  sheetSubtleTag: {
    fontSize: 12,
    color: "#8b8fa3",
  },
  pickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  todayChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#f2f3f8",
  },
  todayChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: c.ink,
  },
  monthNavRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  monthArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#f4f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  monthNavLabel: {
    fontSize: 15.5,
    fontWeight: "700",
    color: c.ink,
  },
  calGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calWeekHeader: {
    width: "14.28%",
    textAlign: "center",
    fontSize: 12.5,
    fontWeight: "600",
    color: c.muted,
    marginBottom: 6,
  },
  calCell: {
    width: "14.28%",
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  calDayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  calDayText: {
    fontSize: 14.5,
    color: c.ink,
    fontVariant: ["tabular-nums"],
  },
  calDayTextSelected: {
    color: "#ffffff",
    fontWeight: "700",
  },
  timePreviewSub: {
    fontSize: 13,
    color: c.muted,
    marginTop: -6,
  },
  timeDoneBtn: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  timeDoneText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#ffffff",
  },
  timeColumns: {
    flexDirection: "row",
    gap: 12,
    marginTop: 6,
  },
  timeCol: {
    flex: 1,
  },
  timeColHeader: {
    fontSize: 12.5,
    fontWeight: "600",
    color: c.muted,
    marginBottom: 6,
    textAlign: "center",
  },
  timeViewport: {
    height: TIME_PICKER_VIEWPORT_HEIGHT,
    position: "relative",
  },
  timeCenterGuide: {
    position: "absolute",
    top: TIME_PICKER_VERTICAL_PADDING + 3,
    left: 2,
    right: 2,
    height: TIME_PICKER_ITEM_HEIGHT - 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e6e8f2",
    backgroundColor: "#f9fafd",
  },
  timeScroll: {
    height: TIME_PICKER_VIEWPORT_HEIGHT,
  },
  timeScrollContent: {
    paddingVertical: TIME_PICKER_VERTICAL_PADDING,
  },
  timeCell: {
    height: TIME_PICKER_ITEM_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  timeCellInner: {
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  timeCellActive: {
    backgroundColor: "#eef0fb",
  },
  timeCellText: {
    fontSize: 15,
    color: c.ink,
    fontVariant: ["tabular-nums"],
  },
  timeCellTextActive: {
    fontWeight: "700",
    color: c.accent,
  },
  discardBody: {
    fontSize: 14.5,
    color: c.muted,
    marginBottom: 18,
  },
  discardActions: {
    flexDirection: "row",
    gap: 10,
  },
  discardKeepBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "#f2f3f8",
    alignItems: "center",
    justifyContent: "center",
  },
  discardKeepText: {
    fontSize: 15,
    fontWeight: "600",
    color: c.ink,
  },
  discardLeaveBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "#fdeaea",
    alignItems: "center",
    justifyContent: "center",
  },
  discardLeaveText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#c53030",
  },
});
