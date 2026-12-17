import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type ComponentRef,
} from "react";
import {
  AppState,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import NetInfo from "@react-native-community/netinfo";
import * as Apple from "expo-apple-authentication";
import * as N from "expo-notifications";
import { backend, appleCredential, signIn } from "../backend";
import {
  dates,
  fresh,
  isSpanActiveOn,
  occurs,
  offset,
  visibleOn,
  ymd,
  type Entry,
  type Item,
} from "../domain";
import {
  createEventDraft,
  createPartnerAuthority,
  draftFromAppointment,
  draftFromEntry,
  draftFromPartnerItem,
  formatDraftScheduleSummary,
  hasPartnerDetailAccess,
  isPartnerDetailEditable,
  isPartnerOriginDraft,
  isPartnerOriginPreview,
  lockPartnerOriginDraft,
  pastelMeta,
  previewVisibleOn,
  reconcileEditorWithPartnerSnapshot,
  reconcilePartnerOriginPreviews,
  reconcileSelfPreviewsWithItems,
  reminderLabel,
  repeatLabel,
  shouldRevokeOpenEditor,
  visiblePreviewsForPartnerSnapshot,
  type EditorSubmitResult,
  type EventDraft,
  type ManagedEditorSession,
  type PartnerAccessSnapshot,
  type PartnerEditorState,
  type SessionPreview,
  type SharedAppointmentRow,
} from "../eventDraft";
import { CalendarStore } from "../store";
import {
  BottomSheet,
  Btn,
  DayPanel,
  LateralDrawer,
  Page,
  Tag,
  WebAppFrame,
  YearMonthPickerModal,
  alert,
  c,
  formatKoreanDay,
  role,
  s,
  message,
  type RoleKey,
} from "../ui";
import {
  DEFAULT_FILTERS,
  buildCalendarGridDays,
  formatKoreanLunar,
  formatSharedTime,
  loadSavedFilters,
  persistFilters,
  type FilterKey,
  type FilterState,
} from "../lunar";
import { Editor } from "../Editor";
import { Pair } from "../Pair";
import { Roster } from "../Roster";
import { reminders } from "../reminders";

type Appointment = SharedAppointmentRow;
type SharedEntry = { id: string; body: Entry };

const KIND_LABEL: Record<Entry["kind"], string> = {
  event: "일정",
  shift: "근무",
  todo: "투두",
  countdown: "디데이",
  journal: "하루 기록",
  code: "근무 코드",
};

const KIND_ICON: Record<Entry["kind"] | "joint" | "preview", string> = {
  event: "•",
  shift: "◷",
  todo: "☐",
  countdown: "⚑",
  journal: "✎",
  code: "⌘",
  joint: "♥",
  preview: "◦",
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

const OWNER_SWATCH: Record<FilterKey, ChipSwatch> = {
  나: role.나,
  너: role.너,
  우리: role.우리,
};

let nextClientSeq = 0;
function nextSessionKey(prefix: string) {
  nextClientSeq += 1;
  return `${prefix}-${nextClientSeq}`;
}

function targetToFilterKey(target: RoleKey): FilterKey {
  if (target === "상대") return "너";
  return target;
}

type GridEventSource = {
  uid: string;
  ownerRole: FilterKey;
  icon: string;
  label: string;
  done?: boolean;
  customAccent?: string;
  customBg?: string;
  startSort: string;
  activeOn: (day: string) => boolean;
  contiguousWith: (prevDay: string, nextDay: string) => boolean;
};

type CellSlot =
  | {
      empty: true;
      slotIndex: number;
    }
  | {
      empty: false;
      slotIndex: number;
      uid: string;
      ownerRole: FilterKey;
      icon: string;
      label: string;
      done?: boolean;
      customAccent?: string;
      customBg?: string;
      contLeft: boolean;
      contRight: boolean;
      showText: boolean;
    };

type UnifiedDayItem =
  | {
      uid: string;
      rowKind: "self";
      ownerRole: "나";
      allDay: boolean;
      sortTime: string;
      startLine: string;
      endLine: string;
      title: string;
      location?: string;
      meta: string;
      done?: boolean;
      raw: Item;
    }
  | {
      uid: string;
      rowKind: "partner";
      ownerRole: "너";
      allDay: boolean;
      sortTime: string;
      startLine: string;
      endLine: string;
      title: string;
      location?: string;
      meta: string;
      done?: boolean;
      editable: boolean;
      shared: SharedEntry;
    }
  | {
      uid: string;
      rowKind: "appointment";
      ownerRole: "우리";
      allDay: boolean;
      sortTime: string;
      startLine: string;
      endLine: string;
      title: string;
      location?: string;
      meta: string;
      done?: boolean;
      appointment: Appointment;
    }
  | {
      uid: string;
      rowKind: "preview";
      ownerRole: FilterKey;
      allDay: boolean;
      sortTime: string;
      startLine: string;
      endLine: string;
      title: string;
      location?: string;
      description?: string;
      meta: string;
      customAccent?: string;
      customBg?: string;
      preview: SessionPreview;
    };

export type MonthAppointmentFetchResult<Row> = {
  data?: Row[] | null;
  error?: unknown;
};

export type MonthAppointmentLoader<Row> = {
  load(request: {
    key: string;
    fetch: () => PromiseLike<MonthAppointmentFetchResult<Row>>;
    apply: (result: { key: string; rows: Row[]; error: unknown }) => void;
    force?: boolean;
  }): Promise<void>;
  invalidate(): void;
};

// 월간 약속 조회 단일화: 같은 키(owner:peer:grid)의 진행 중 요청은 공유하고(폴링이 느린 요청을
// 무효화하지 않음), 키 변경·권한 변경·언마운트·쓰기 성공(force)으로 세대가 바뀌면 늦은 응답은 버린다.
export function createMonthAppointmentLoader<Row>(): MonthAppointmentLoader<Row> {
  let generation = 0;
  let currentKey = "";
  let inFlight: { key: string; generation: number; promise: Promise<void> } | null =
    null;

  function invalidate() {
    generation++;
    inFlight = null;
  }

  function load({
    key,
    fetch,
    apply,
    force = false,
  }: Parameters<MonthAppointmentLoader<Row>["load"]>[0]): Promise<void> {
    if (
      !force &&
      inFlight &&
      inFlight.key === key &&
      inFlight.generation === generation
    ) {
      return inFlight.promise;
    }
    if (force || key !== currentKey) invalidate();
    currentKey = key;
    const myGeneration = generation;
    const entry: { key: string; generation: number; promise: Promise<void> } = {
      key,
      generation: myGeneration,
      promise: Promise.resolve(),
    };
    entry.promise = (async () => {
      let result: { rows: Row[]; error: unknown };
      try {
        const res = await fetch();
        result = res.error
          ? { rows: [], error: res.error }
          : { rows: res.data ?? [], error: null };
      } catch (e) {
        result = { rows: [], error: e ?? Error("appointments") };
      }
      if (inFlight === entry) inFlight = null;
      if (myGeneration !== generation) return;
      apply({ key, ...result });
    })();
    inFlight = entry;
    return entry.promise;
  }

  return { load, invalidate };
}

export type FabAction = Entry["kind"];

// Six quick-add menu rows preserving all six record kinds including 근무
export const FAB_MENU_ITEMS: readonly {
  label: string;
  action: FabAction;
}[] = [
  { label: "일정", action: "event" },
  { label: "근무", action: "shift" },
  { label: "하루 기록", action: "journal" },
  { label: "투두", action: "todo" },
  { label: "디데이", action: "countdown" },
  { label: "근무코드 추가", action: "code" },
];

type WebFocusableNode = {
  focus?: () => void;
  scrollIntoView?: (options?: { block?: string }) => void;
  getAttribute?: (name: string) => string | null;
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

const WEB_FOCUS_MENU_ITEM_STYLE = {
  backgroundColor: c.accentSoft,
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineColor: c.accent,
  outlineOffset: -2,
} as object;

const WEB_FOCUS_FAB_STYLE = {
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineColor: c.accent,
  outlineOffset: 2,
} as object;

function MenuLineIcon({ action }: { action: FabAction }) {
  const stroke = c.accent;
  if (action === "event") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 4,
          borderWidth: 1.6,
          borderColor: stroke,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            height: 4.5,
            borderBottomWidth: 1.5,
            borderBottomColor: stroke,
          }}
        />
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: 3.5,
              height: 3.5,
              borderRadius: 2,
              backgroundColor: stroke,
            }}
          />
        </View>
      </View>
    );
  }
  if (action === "shift") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 7,
            height: 3.5,
            borderTopLeftRadius: 2,
            borderTopRightRadius: 2,
            borderWidth: 1.5,
            borderBottomWidth: 0,
            borderColor: stroke,
          }}
        />
        <View
          style={{
            width: 16,
            height: 11.5,
            borderRadius: 3,
            borderWidth: 1.6,
            borderColor: stroke,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: 6,
              height: 1.5,
              borderRadius: 1,
              backgroundColor: stroke,
            }}
          />
        </View>
      </View>
    );
  }
  if (action === "todo") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 4,
          borderWidth: 1.6,
          borderColor: stroke,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 8,
            height: 4.5,
            borderLeftWidth: 1.8,
            borderBottomWidth: 1.8,
            borderColor: stroke,
            transform: [{ rotate: "-45deg" }, { translateY: -0.5 }],
          }}
        />
      </View>
    );
  }
  if (action === "countdown") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          justifyContent: "center",
          paddingLeft: 3,
        }}
      >
        <View
          style={{
            width: 12,
            height: 14,
            borderLeftWidth: 1.8,
            borderLeftColor: stroke,
          }}
        >
          <View
            style={{
              marginLeft: 1,
              width: 10,
              height: 8,
              borderWidth: 1.6,
              borderLeftWidth: 0,
              borderColor: stroke,
              borderTopRightRadius: 2,
              borderBottomRightRadius: 2,
            }}
          />
        </View>
      </View>
    );
  }
  if (action === "code") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 9,
          borderWidth: 1.6,
          borderColor: stroke,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 5,
            height: 5,
            borderLeftWidth: 1.6,
            borderBottomWidth: 1.6,
            borderColor: stroke,
            transform: [{ translateX: 1 }, { translateY: -1 }],
          }}
        />
      </View>
    );
  }
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 3.5,
        borderWidth: 1.6,
        borderColor: stroke,
        paddingHorizontal: 3,
        justifyContent: "space-evenly",
      }}
    >
      <View
        style={{ height: 1.5, backgroundColor: stroke, borderRadius: 1 }}
      />
      <View
        style={{
          height: 1.5,
          width: "72%",
          backgroundColor: stroke,
          borderRadius: 1,
        }}
      />
    </View>
  );
}

function FabPlusGlyph({ open }: { open: boolean }) {
  return (
    <View
      style={{
        width: 24,
        height: 24,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ rotate: open ? "45deg" : "0deg" }],
      }}
    >
      <View
        style={{
          position: "absolute",
          width: 22,
          height: 2.5,
          borderRadius: 1.25,
          backgroundColor: "#ffffff",
        }}
      />
      <View
        style={{
          position: "absolute",
          width: 2.5,
          height: 22,
          borderRadius: 1.25,
          backgroundColor: "#ffffff",
        }}
      />
    </View>
  );
}

export function FabQuickActions({
  open,
  fabBottom,
  onToggle,
  onClose,
  onSelect,
}: {
  open: boolean;
  fabBottom: number;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (kind: FabAction) => void;
}) {
  const isWeb = Platform.OS === "web";
  const fabBtnRef = useRef<ComponentRef<typeof Pressable>>(null);
  const optionRefs = useRef<(ComponentRef<typeof Pressable> | null)[]>([]);
  const onCloseRef = useRef(onClose);
  const closingBySelectRef = useRef(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || !isWeb || typeof document === "undefined") return;
    closingBySelectRef.current = false;
    const doc = document;
    const prevActive = doc.activeElement as unknown as WebFocusableNode | null;
    const isBodyOrRoot =
      !prevActive ||
      (prevActive as unknown) === doc.body ||
      (prevActive as unknown) === doc.documentElement;
    const fabNode = fabBtnRef.current as unknown as WebFocusableNode | null;

    let triggerEl: WebFocusableNode | null =
      fabNode && typeof fabNode.focus === "function"
        ? fabNode
        : isBodyOrRoot
          ? null
          : prevActive;

    if (!triggerEl && typeof doc.querySelectorAll === "function") {
      const candidates = Array.from(
        doc.querySelectorAll('[role="button"], button'),
      ) as unknown as WebFocusableNode[];
      triggerEl =
        candidates.find((el) => {
          const aria = el.getAttribute?.("aria-label")?.trim();
          const text = el.textContent?.trim();
          return (
            aria === "빠른 추가 열기" ||
            aria === "추가 메뉴 닫기" ||
            text === "+ 추가"
          );
        }) ?? null;
    }

    const firstOption = optionRefs.current[0] as unknown as WebFocusableNode | null;
    if (firstOption && typeof firstOption.focus === "function") {
      firstOption.focus();
    } else if (fabNode && typeof fabNode.focus === "function") {
      fabNode.focus();
    }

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
          ...FAB_MENU_ITEMS.map((_, idx) => optionRefs.current[idx]),
          fabBtnRef.current,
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
      if (closingBySelectRef.current) return;
      const target = triggerEl ?? fabNode;
      if (
        target &&
        typeof target.focus === "function" &&
        (typeof doc.contains !== "function" ||
          doc.contains(target as unknown as Node)) &&
        (doc.activeElement as unknown) !== (target as unknown)
      ) {
        target.focus();
      }
    };
  }, [open, isWeb]);

  return (
    <>
      {open && (
        <View
          accessibilityViewIsModal
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 50,
              justifyContent: "flex-end",
              alignItems: "flex-end",
            },
          ]}
        >
          <Pressable
            accessibilityRole={isWeb ? undefined : "button"}
            accessibilityLabel="추가 메뉴 닫기"
            {...(isWeb
              ? ({ tabIndex: null, "aria-hidden": true } as object)
              : null)}
            onPress={() => {
              closingBySelectRef.current = false;
              onClose();
            }}
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "rgba(27, 27, 45, 0.18)" },
            ]}
          />
          <View
            accessibilityRole="menu"
            accessibilityLabel="빠른 추가 메뉴"
            style={
              {
                marginRight: 16,
                marginBottom: fabBottom + 60,
                minWidth: 164,
                borderRadius: 16,
                backgroundColor: c.surface,
                borderWidth: 1,
                borderColor: c.border,
                paddingVertical: 6,
                paddingHorizontal: 6,
                gap: 2,
                ...(Platform.OS === "web"
                  ? { boxShadow: "0 10px 28px rgba(27, 27, 45, 0.14)" }
                  : {
                      shadowColor: "#1b1b2d",
                      shadowOffset: { width: 0, height: 6 },
                      shadowOpacity: 0.14,
                      shadowRadius: 14,
                      elevation: 12,
                    }),
              } as unknown as object
            }
          >
            {FAB_MENU_ITEMS.map((menu, idx) => (
              <Pressable
                key={menu.action}
                ref={(node) => {
                  optionRefs.current[idx] = node;
                }}
                accessibilityRole="button"
                accessibilityLabel={menu.label}
                onFocus={isWeb ? () => setFocusedId(menu.action) : undefined}
                onBlur={
                  isWeb
                    ? () =>
                        setFocusedId((prev) =>
                          prev === menu.action ? null : prev,
                        )
                    : undefined
                }
                onPress={() => {
                  closingBySelectRef.current = true;
                  onSelect(menu.action);
                }}
                style={({ pressed }) => [
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingVertical: 9,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    backgroundColor: pressed ? c.accentSoft : "transparent",
                  },
                  isWeb && focusedId === menu.action
                    ? WEB_FOCUS_MENU_ITEM_STYLE
                    : null,
                ]}
              >
                <View
                  style={{
                    width: 20,
                    height: 20,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <MenuLineIcon action={menu.action} />
                </View>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: "600",
                    color: c.ink,
                  }}
                >
                  {menu.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <Pressable
        ref={fabBtnRef}
        accessibilityRole="button"
        accessibilityLabel={open ? "추가 메뉴 닫기" : "빠른 추가 열기"}
        accessibilityState={{ expanded: open }}
        onFocus={isWeb ? () => setFocusedId("__fab__") : undefined}
        onBlur={
          isWeb
            ? () =>
                setFocusedId((prev) => (prev === "__fab__" ? null : prev))
            : undefined
        }
        onPress={() => {
          if (open) {
            closingBySelectRef.current = false;
            onClose();
          } else {
            onToggle();
          }
        }}
        style={({ pressed }) => [
          {
            position: "absolute",
            right: 16,
            bottom: fabBottom,
            width: 52,
            height: 52,
            borderRadius: 26,
            backgroundColor: open ? c.ink : c.accent,
            alignItems: "center",
            justifyContent: "center",
            zIndex: 52,
            opacity: pressed ? 0.88 : 1,
          },
          isWeb && focusedId === "__fab__" ? WEB_FOCUS_FAB_STYLE : null,
        ]}
      >
        <FabPlusGlyph open={open} />
      </Pressable>
    </>
  );
}

function DayEntryActions({
  item,
  title,
  onToggleTodo,
  onEdit,
  onDelete,
}: {
  item: Item;
  title: string;
  onToggleTodo: (itemId: string, entry: Entry) => void;
  onEdit: (item: Item) => void;
  onDelete: (itemId: string, displayTitle: string) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: 6,
        paddingTop: 6,
        borderTopWidth: 1,
        borderTopColor: "rgba(27, 27, 45, 0.08)",
      }}
    >
      {item.body.kind === "todo" && (
        <Btn
          compact
          chosen={!item.body.done}
          tone={item.body.done ? "outline" : "default"}
          text={item.body.done ? "완료 취소" : "완료"}
          onPress={() => onToggleTodo(item.id, item.body)}
        />
      )}
      <Btn
        compact
        tone="outline"
        text="편집"
        onPress={() => onEdit(item)}
      />
      <Btn
        compact
        tone="danger"
        text="삭제"
        onPress={() => onDelete(item.id, title)}
      />
    </View>
  );
}

function formatSheetSolarDate(ymdStr: string) {
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  const dt = new Date(ymdStr + "T12:00:00");
  if (Number.isNaN(dt.getTime())) return ymdStr;
  return `${dt.getMonth() + 1}. ${dt.getDate()}. ${names[dt.getDay()]}`;
}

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
  return title;
}

function formatPreviewDisplayTitle(draft: EventDraft, today: string) {
  if (draft.kind === "journal") {
    return (
      [draft.mood, draft.intensity].filter(Boolean).join(" · ") ||
      draft.title ||
      "하루 기록"
    );
  }
  if (draft.kind === "countdown") {
    const diff = (Date.parse(draft.startDate) - Date.parse(today)) / 86400000;
    return (
      draft.title +
      (diff === 0 ? " · D-DAY" : diff > 0 ? " · D-" + diff : " · D+" + -diff)
    );
  }
  return draft.title;
}

function hydrateDraftFromItem(item: Item): EventDraft {
  const base = draftFromEntry(item.body, { id: item.id });
  return {
    ...base,
    ...(item.body.endDate ? { endDate: item.body.endDate } : null),
    ...(item.body.location ? { place: item.body.location } : null),
  };
}

function HamburgerIcon() {
  return (
    <View style={{ width: 18, height: 14, justifyContent: "space-between" }}>
      <View
        style={{
          height: 2,
          borderRadius: 1,
          backgroundColor: c.ink,
          width: 18,
        }}
      />
      <View
        style={{
          height: 2,
          borderRadius: 1,
          backgroundColor: c.ink,
          width: 14,
        }}
      />
      <View
        style={{
          height: 2,
          borderRadius: 1,
          backgroundColor: c.ink,
          width: 18,
        }}
      />
    </View>
  );
}

function GearIcon({ active }: { active?: boolean }) {
  return (
    <Text
      style={{
        fontSize: 19,
        lineHeight: 22,
        color: active ? c.accent : c.ink,
        textAlign: "center",
      }}
    >
      ⚙
    </Text>
  );
}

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
            <Tag who="너" />
            <Tag who="우리" />
          </View>
          <Text style={{ fontSize: 28, fontWeight: "700", color: c.ink }}>
            데이위브
          </Text>
          <Text style={[s.body, { color: c.muted }]}>
            {owner === null
              ? "계정 확인 중…"
              : "내 근무표와 함께할 날을 한눈에 보세요."}
          </Text>
        </View>
        {owner !== null && (
          <Apple.AppleAuthenticationButton
            buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={12}
            style={{ height: 48 }}
            onPress={() => signIn().catch((e) => setError(message(e)))}
          />
        )}
        {!!error && (
          <View style={s.errorBox}>
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}
      </View>
    </Page>
  );
}

export function Calendar({ owner }: { owner: string }) {
  const insets = useSafeAreaInsets();
  const store = useMemo(() => new CalendarStore(owner), [owner]),
    alive = useRef(true),
    scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const [items, setItems] = useState(() => store.items()),
    [pending, setPending] = useState(() => store.count()),
    [conflicts, setConflicts] = useState(() => store.conflicts());

  const [day, setDay] = useState(() => ymd(new Date())),
    [online, setOnline] = useState(false),
    [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS),
    [status, setStatus] = useState("");

  // 공유 쓰기(약속 추가·삭제 등)가 성공하면 월간 약속을 강제 재조회해 쓰기 이전에 시작한 요청을 무효화한다.
  const onSharedWriteRef = useRef<() => void>(() => {});
  const [partnerAuthority] = useState(() => {
    const authority = createPartnerAuthority(owner, () => backend);
    const runAction = authority.runAction;
    authority.runAction = ((fn, options) =>
      runAction(async () => {
        const res = await fn();
        if (!res?.error) onSharedWriteRef.current();
        return res;
      }, options)) as typeof runAction;
    return authority;
  });
  const [monthApptLoader] = useState(() =>
    createMonthAppointmentLoader<Appointment>(),
  );
  const [editorState, setEditorState] = useState<PartnerEditorState>({
      active: null,
      suspendedPartner: null,
    }),
    [previews, setPreviews] = useState<SessionPreview[]>([]),
    [partnerAccess, setPartnerAccess] = useState<PartnerAccessSnapshot>(() =>
      partnerAuthority.getSnapshot(),
    );

  const [monthApptState, setMonthApptState] = useState<{
    key: string;
    rows: Appointment[];
    error: string;
  }>({
    key: "",
    rows: [],
    error: "",
  });

  const [roster, setRoster] = useState(false),
    [settings, setSettings] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false),
    [pickerOpen, setPickerOpen] = useState(false),
    [panelOpen, setPanelOpen] = useState(false),
    [panelExpanded, setPanelExpanded] = useState(false),
    [expandedRowUid, setExpandedRowUid] = useState<string | null>(null),
    [fabOpen, setFabOpen] = useState(false),
    [codesOpen, setCodesOpen] = useState(false),
    [pairSheetOpen, setPairSheetOpen] = useState(false);

  const editorSession = editorState.active;
  const peerId = partnerAccess.suspended ? "" : partnerAccess.peerId;
  const sharedItems = useMemo(
    () => (!partnerAccess.suspended && peerId ? partnerAccess.shared : []),
    [partnerAccess.suspended, peerId, partnerAccess.shared],
  );

  const today = ymd(new Date());
  const month = day.slice(0, 7);
  const currentYearNum = Number(today.slice(0, 4));
  const currentMonthNum = Number(today.slice(5, 7));
  const activeYearNum = Number(day.slice(0, 4));
  const activeMonthNum = Number(day.slice(5, 7));

  const grid = useMemo(() => buildCalendarGridDays(month), [month]);
  const sharedFilterEnabled = filters.너 || filters.우리;
  const sharedAppointmentsNeeded = filters.우리 || settings || pairSheetOpen;
  const apptQueryKey = `${owner}:${peerId}:${grid.rangeStart}:${grid.rangeEnd}`;

  useEffect(() => {
    let mounted = true;
    void loadSavedFilters(owner).then((saved) => {
      if (mounted) setFilters(saved);
    });
    return () => {
      mounted = false;
    };
  }, [owner]);

  function toggleFilter(target: FilterKey) {
    setFilters((prev) => {
      const enabledCount =
        (prev.나 ? 1 : 0) + (prev.너 ? 1 : 0) + (prev.우리 ? 1 : 0);
      if (prev[target] && enabledCount <= 1) {
        return prev;
      }
      const next = { ...prev, [target]: !prev[target] };
      void persistFilters(owner, next);
      return next;
    });
  }

  const enableFilter = useCallback(
    (target: FilterKey) => {
      setFilters((prev) => {
        if (prev[target]) return prev;
        const next = { ...prev, [target]: true };
        void persistFilters(owner, next);
        return next;
      });
    },
    [owner],
  );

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

  const refreshMonthAppointments = useCallback(
    async (options?: { force?: boolean }) => {
      const api = backend;
      if (
        !api ||
        owner === "local" ||
        !online ||
        !peerId ||
        partnerAccess.suspended ||
        !sharedAppointmentsNeeded ||
        !alive.current
      ) {
        return;
      }
      const { rangeStart, rangeEnd } = grid;
      await monthApptLoader.load({
        key: apptQueryKey,
        force: options?.force,
        fetch: () =>
          api
            .from("appointments")
            .select("id,day,title")
            .gte("day", rangeStart)
            .lte("day", rangeEnd),
        apply: ({ key, rows, error }) => {
          if (!alive.current) return;
          setMonthApptState({
            key,
            rows: error ? [] : rows,
            error: error ? message(error) : "",
          });
        },
      });
    },
    [
      owner,
      online,
      peerId,
      partnerAccess.suspended,
      sharedAppointmentsNeeded,
      apptQueryKey,
      grid,
      monthApptLoader,
    ],
  );

  const refreshMonthApptRef = useRef(refreshMonthAppointments);
  useEffect(() => {
    refreshMonthApptRef.current = refreshMonthAppointments;
    onSharedWriteRef.current = () => {
      void refreshMonthAppointments({ force: true });
    };
  }, [refreshMonthAppointments]);

  useEffect(() => {
    let lastSnapshot = partnerAuthority.getSnapshot();
    let lastAppointments = partnerAuthority.getState().appointments;
    applyPartnerSnapshot(lastSnapshot);
    const unsubscribe = partnerAuthority.subscribe((next) => {
      if (next.snapshot !== lastSnapshot) {
        lastSnapshot = next.snapshot;
        if (!next.snapshot.peerId || next.snapshot.suspended) {
          monthApptLoader.invalidate();
        }
        applyPartnerSnapshot(next.snapshot);
      }
      if (next.appointments !== lastAppointments) {
        lastAppointments = next.appointments;
        void refreshMonthApptRef.current();
      }
    });
    return () => {
      unsubscribe();
    };
  }, [partnerAuthority, applyPartnerSnapshot, monthApptLoader]);

  useEffect(() => {
    void refreshMonthAppointments();
    // 보기(월·그리드)·상대·권한·온라인 조건이 바뀌거나 언마운트되면 진행 중 응답을 버린다.
    return () => {
      monthApptLoader.invalidate();
    };
  }, [refreshMonthAppointments, monthApptLoader]);

  const monthAppointments = useMemo(
    () =>
      online &&
      Boolean(backend) &&
      owner !== "local" &&
      Boolean(peerId) &&
      !partnerAccess.suspended &&
      monthApptState.key === apptQueryKey
        ? monthApptState.rows
        : [],
    [
      online,
      owner,
      peerId,
      partnerAccess.suspended,
      monthApptState.key,
      monthApptState.rows,
      apptQueryKey,
    ],
  );

  const pairError =
    partnerAccess.error ||
    (monthApptState.key === apptQueryKey ? monthApptState.error : "");
  const pairLoading =
    online &&
    Boolean(backend) &&
    owner !== "local" &&
    sharedFilterEnabled &&
    !partnerAccess.loaded;

  const reload = useCallback(() => {
    if (!alive.current) return;
    const nextItems = store.items();
    setItems(nextItems);
    setPreviews((prev) => reconcileSelfPreviewsWithItems(prev, nextItems));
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

  const shouldPollPartner =
    online &&
    Boolean(backend) &&
    owner !== "local" &&
    !pairSheetOpen &&
    (sharedFilterEnabled ||
      settings ||
      previews.some(isPartnerOriginPreview) ||
      isPartnerOriginDraft(editorSession?.draft) ||
      Boolean(editorState.suspendedPartner));

  useEffect(() => {
    if (!shouldPollPartner) return;
    void refreshPartnerAccess();
    const timer = setInterval(() => {
      void refreshPartnerAccess();
      void refreshMonthApptRef.current();
    }, 10000);
    return () => clearInterval(timer);
  }, [shouldPollPartner, refreshPartnerAccess]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    void reminders(items, owner).catch((e) => {
      if (alive.current) setStatus(message(e));
    });
  }, [items, owner]);

  useEffect(() => {
    if (
      !settings ||
      Boolean(editorSession) ||
      pairSheetOpen ||
      codesOpen ||
      pickerOpen ||
      drawerOpen ||
      fabOpen ||
      Platform.OS !== "web" ||
      typeof window === "undefined"
    )
      return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setSettings(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    settings,
    editorSession,
    pairSheetOpen,
    codesOpen,
    pickerOpen,
    drawerOpen,
    fabOpen,
  ]);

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
      key: nextSessionKey("editor"),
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

  function openPreviewInEditor(target: SessionPreview) {
    if (isPartnerOriginPreview(target)) {
      const originId = target.originId ?? target.draft.id;
      const originPeer = target.originPeerId ?? target.draft.partnerPeerId;
      if (!hasPartnerDetailAccess(originId, originPeer, partnerAccess)) {
        removePreview(target.previewId);
        return;
      }
    }
    setPanelOpen(false);
    setPairSheetOpen(false);
    openEditor(
      {
        ...lockPartnerOriginDraft(target.draft),
        previewId: target.previewId,
      },
      true,
    );
  }

  async function deleteSharedAppointment(appointmentId: string) {
    if (!backend || !peerId) return;
    const outcome = await partnerAuthority.runAction(() =>
      backend!.from("appointments").delete().eq("id", appointmentId),
    );
    if (!outcome.ok) {
      alert("공유 일정", message(outcome.error));
      return;
    }
    void refreshMonthAppointments();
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
          existingMatch?.previewId ?? nextSessionKey("preview");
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
          updatedAt: nextClientSeq,
        };
        setPreviews((prev) => [
          ...prev.filter((p) => p.previewId !== previewId),
          nextPreview,
        ]);
        enableFilter("너");
        setEditorState((prev) => ({ ...prev, active: null }));
        return;
      }

      const previewId =
        existingMatch?.previewId ?? nextSessionKey("preview");
      const nextPreview: SessionPreview = {
        previewId,
        originId: existingMatch?.originId ?? result.draft.id,
        originSource: existingMatch?.originSource ?? result.draft.source,
        draft: { ...result.draft, previewId },
        reason: result.reason,
        updatedAt: nextClientSeq,
      };
      setPreviews((prev) => [
        ...prev.filter((p) => p.previewId !== previewId),
        nextPreview,
      ]);
      enableFilter(targetToFilterKey(result.draft.target));
      setEditorState((prev) => ({ ...prev, active: null }));
      return;
    }

    if (isPartnerOriginDraft(result.draft)) {
      setEditorState((prev) => ({ ...prev, active: null }));
      return;
    }

    if (result.mode === "shared-appointment") {
      if (!backend || !peerId) {
        alert("공유 일정", "상대와 연결된 온라인 상태에서 저장할 수 있어요.");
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
        alert("공유 일정", message(outcome.error));
        return;
      }
      if (result.draft.previewId) removePreview(result.draft.previewId);
      enableFilter("우리");
      void refreshMonthAppointments();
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
      if (e.kind !== "code") enableFilter("나");
      closeActiveEditor();
      if (e.remind && Platform.OS !== "web") {
        void N.requestPermissionsAsync()
          .then(() => reminders(store.items(), owner))
          .catch((err) => alert("알림", message(err)));
      }
    } catch (err) {
      alert("저장", message(err));
    }
  }

  function toggleTodoDone(itemId: string, entry: Entry) {
    save([{ id: itemId, body: { ...entry, done: !entry.done } }]);
  }

  function editEntryFromPanel(item: Item) {
    setPanelOpen(false);
    openEditor(hydrateDraftFromItem(item), true);
  }

  function confirmDeleteEntry(itemId: string, displayTitle: string) {
    alert("기록을 삭제할까요?", displayTitle, [
      { text: "취소" },
      {
        text: "삭제",
        onPress: () => save([{ id: itemId, body: null }]),
      },
    ]);
  }

  function handleSelectCell(date: string) {
    setDay(date);
    setRoster(false);
    setFabOpen(false);
    setDrawerOpen(false);
    setExpandedRowUid(null);
    setPanelOpen(true);
  }

  function jumpToToday() {
    const nowStr = ymd(new Date());
    setDay(nowStr);
    setRoster(false);
    setFabOpen(false);
    setDrawerOpen(false);
  }

  const moveMonth = useCallback((delta: number) => {
    setDay((prevDay) => {
      const d = new Date(prevDay + "T12:00:00");
      const origDate = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + delta);
      const targetMonth = [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
      ].join("-");
      const targetDays = dates(targetMonth);
      const clampedDay = Math.min(origDate, targetDays.length);
      return `${targetMonth}-${String(clampedDay).padStart(2, "0")}`;
    });
    setRoster(false);
    setFabOpen(false);
    setDrawerOpen(false);
  }, []);

  const monthSwipeResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 26 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
        onPanResponderRelease: (_, g) => {
          if (g.dx <= -48) {
            moveMonth(1);
          } else if (g.dx >= 48) {
            moveMonth(-1);
          }
        },
      }),
    [moveMonth],
  );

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
      alert("계정", message(e));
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

  const editableSharedIds = useMemo(
    () =>
      new Set(
        sharedItems
          .filter((item) => isPartnerDetailEditable(item.body))
          .map((item) => item.id),
      ),
    [sharedItems],
  );

  const overlaidSelfIds = useMemo(
    () =>
      new Set(
        activePreviews
          .filter(
            (p) =>
              p.originSource === "self" &&
              p.originId &&
              p.draft.target === "나",
          )
          .map((p) => p.originId!),
      ),
    [activePreviews],
  );

  const overlaidPartnerIds = useMemo(
    () =>
      new Set(
        activePreviews
          .filter(
            (p) =>
              p.originSource === "partner" &&
              p.originId &&
              p.draft.target === "상대" &&
              (!partnerAccess.loaded || editableSharedIds.has(p.originId)),
          )
          .map((p) => p.originId!),
      ),
    [activePreviews, partnerAccess.loaded, editableSharedIds],
  );

  const overlaidAppointmentIds = useMemo(
    () =>
      new Set(
        activePreviews
          .filter(
            (p) =>
              p.originSource === "appointment" &&
              p.originId &&
              p.draft.target === "우리",
          )
          .map((p) => p.originId!),
      ),
    [activePreviews],
  );

  const codeItems = useMemo(
    () => items.filter((i) => i.body.kind === "code"),
    [items],
  );

  const existingJournalForSelectedDay = useMemo(
    () =>
      items.find(
        (i) => i.body.kind === "journal" && i.body.date === day,
      ),
    [items, day],
  );

  // Build unified event sources for month grid (respecting 나 / 너 / 우리 multi-filter + session previews + contiguous multi-day / overnight bars)
  const gridSources = useMemo((): GridEventSource[] => {
    const out: GridEventSource[] = [];

    if (filters.나) {
      for (const item of items) {
        if (item.body.kind === "code" || overlaidSelfIds.has(item.id)) continue;
        const e = item.body;
        const overnight = !!e.start && !!e.end && e.end < e.start;
        const multiSpan =
          e.repeat === "none" && !!e.endDate && e.endDate > e.date;
        const icon = e.done ? "✓" : KIND_ICON[e.kind];
        out.push({
          uid: "me-" + item.id,
          ownerRole: "나",
          icon,
          label: formatDisplayTitle(e, today),
          done: e.done,
          startSort: multiSpan ? "00:00" : e.start || "00:01",
          activeOn: (d) => visibleOn(e, d),
          contiguousWith: (prevD, nextD) => {
            if (multiSpan && isSpanActiveOn(e, prevD) && isSpanActiveOn(e, nextD))
              return true;
            if (overnight && occurs(e, prevD) && offset(prevD, 1) === nextD)
              return true;
            return false;
          },
        });
      }
    }

    if (filters.우리 && peerId) {
      for (const app of monthAppointments) {
        if (overlaidAppointmentIds.has(app.id)) continue;
        out.push({
          uid: "us-" + app.id,
          ownerRole: "우리",
          icon: KIND_ICON.joint,
          label: app.title,
          startSort: "00:00",
          activeOn: (d) => app.day === d,
          contiguousWith: () => false,
        });
      }
    }

    if (filters.너 && peerId) {
      for (const sItem of sharedItems) {
        if (overlaidPartnerIds.has(sItem.id)) continue;
        const pEntry: Entry = { ...sItem.body, kind: "event" };
        const overnight =
          !!pEntry.start && !!pEntry.end && pEntry.end < pEntry.start;
        const multiSpan =
          pEntry.repeat === "none" &&
          !!pEntry.endDate &&
          pEntry.endDate > pEntry.date;
        out.push({
          uid: "peer-" + sItem.id,
          ownerRole: "너",
          icon: pEntry.start ? KIND_ICON.shift : KIND_ICON.event,
          label: pEntry.title,
          startSort: multiSpan ? "00:00" : pEntry.start || "00:02",
          activeOn: (d) => visibleOn(pEntry, d),
          contiguousWith: (prevD, nextD) => {
            if (
              multiSpan &&
              isSpanActiveOn(pEntry, prevD) &&
              isSpanActiveOn(pEntry, nextD)
            )
              return true;
            if (
              overnight &&
              occurs(pEntry, prevD) &&
              offset(prevD, 1) === nextD
            )
              return true;
            return false;
          },
        });
      }
    }

    for (const preview of activePreviews) {
      const ownerRole = targetToFilterKey(preview.draft.target);
      if (!filters[ownerRole]) continue;
      const d = preview.draft;
      const multiDay = d.endDate > d.startDate;
      const colorMeta = pastelMeta(d.color);
      out.push({
        uid: "preview-" + preview.previewId,
        ownerRole,
        icon: KIND_ICON.preview,
        label: formatPreviewDisplayTitle(d, today),
        done: d.done,
        customAccent: colorMeta.hex || undefined,
        customBg: colorMeta.soft || undefined,
        startSort: multiDay
          ? "00:00"
          : !d.allDay && ["event", "shift"].includes(d.kind) && d.startTime
            ? d.startTime
            : "00:03",
        activeOn: (dayStr) => previewVisibleOn(preview, dayStr),
        contiguousWith: (prevD, nextD) =>
          multiDay &&
          offset(prevD, 1) === nextD &&
          previewVisibleOn(preview, prevD) &&
          previewVisibleOn(preview, nextD),
      });
    }

    out.sort((a, b) => a.startSort.localeCompare(b.startSort));
    return out;
  }, [
    filters,
    items,
    today,
    peerId,
    monthAppointments,
    sharedItems,
    activePreviews,
    overlaidSelfIds,
    overlaidPartnerIds,
    overlaidAppointmentIds,
  ]);

  // Compute week-by-week lane layout (max 3 visible slots + +N overflow, preserving contiguous bars across adjacent columns)
  const weekLayouts = useMemo(() => {
    return grid.weeks.map((week) => {
      const weekDates = week.map((cItem) => cItem.date);
      const activePerCol = weekDates.map((d) =>
        gridSources.filter((src) => src.activeOn(d)),
      );

      const colSlots: (GridEventSource | null)[][] = Array.from(
        { length: 7 },
        () => [],
      );

      for (let col = 0; col < 7; col++) {
        const d = weekDates[col];
        const prevD = col > 0 ? weekDates[col - 1] : "";
        const dayEvents = activePerCol[col];

        if (col > 0) {
          colSlots[col - 1].forEach((prevSrc, lane) => {
            if (
              prevSrc &&
              dayEvents.includes(prevSrc) &&
              prevSrc.contiguousWith(prevD, d)
            ) {
              colSlots[col][lane] = prevSrc;
            }
          });
        }

        for (const src of dayEvents) {
          if (colSlots[col].includes(src)) continue;
          let lane = 0;
          while (colSlots[col][lane]) lane++;
          colSlots[col][lane] = src;
        }
      }

      return weekDates.map((d, col) => {
        const totalEvents = activePerCol[col].length;
        const slots: CellSlot[] = [];
        let shownCount = 0;

        for (let lane = 0; lane < 3; lane++) {
          const src = colSlots[col][lane] ?? null;
          if (!src) {
            slots.push({ empty: true, slotIndex: lane });
            continue;
          }
          shownCount++;
          const prevD = col > 0 ? weekDates[col - 1] : "";
          const nextD = col < 6 ? weekDates[col + 1] : "";
          const contLeft =
            col > 0 &&
            colSlots[col - 1][lane]?.uid === src.uid &&
            src.contiguousWith(prevD, d);
          const contRight =
            col < 6 &&
            colSlots[col + 1][lane]?.uid === src.uid &&
            src.contiguousWith(d, nextD);

          slots.push({
            empty: false,
            slotIndex: lane,
            uid: src.uid,
            ownerRole: src.ownerRole,
            icon: src.icon,
            label: src.label,
            done: src.done,
            customAccent: src.customAccent,
            customBg: src.customBg,
            contLeft,
            contRight,
            showText: !contLeft,
          });
        }

        const overflow = Math.max(0, totalEvents - shownCount);
        return { slots, overflow, totalEvents };
      });
    });
  }, [grid.weeks, gridSources]);

  // Unified day list for the ~50% bottom DayPanel: All-day first, then timed ascending
  const unifiedDayList = useMemo((): UnifiedDayItem[] => {
    const allDayList: UnifiedDayItem[] = [];
    const timedList: UnifiedDayItem[] = [];

    if (filters.나) {
      const myVisible = items.filter(
        (i) => !overlaidSelfIds.has(i.id) && visibleOn(i.body, day),
      );
      for (const i of myVisible) {
        const e = i.body;
        const title = formatDisplayTitle(e, today);
        const overnight = !!e.start && !!e.end && e.end < e.start;
        const carried =
          overnight && !occurs(e, day) && occurs(e, offset(day, -1));
        const multiSpan =
          e.repeat === "none" && !!e.endDate && e.endDate > e.date;

        const metaParts: string[] = [KIND_LABEL[e.kind]];
        if (multiSpan) metaParts.push(`${e.date.slice(5)}~${e.endDate!.slice(5)}`);
        if (REPEAT_LABEL[e.repeat]) metaParts.push(REPEAT_LABEL[e.repeat]);
        if (
          (e.kind === "event" || e.kind === "shift") &&
          e.visibility !== "private"
        ) {
          metaParts.push(VISIBILITY_LABEL[e.visibility]);
        }

        if (!e.start) {
          allDayList.push({
            uid: "me-" + i.id,
            rowKind: "self",
            ownerRole: "나",
            allDay: true,
            sortTime: "",
            startLine: "종일",
            endLine: multiSpan ? `~${e.endDate!.slice(5)}` : "",
            title,
            location: e.location,
            meta: metaParts.join(" · "),
            done: e.done,
            raw: i,
          });
        } else {
          timedList.push({
            uid: "me-" + i.id,
            rowKind: "self",
            ownerRole: "나",
            allDay: false,
            sortTime: carried ? "00:00" : e.start,
            startLine: carried ? `전날 ${e.start}` : e.start,
            endLine: overnight && !carried ? `익일 ${e.end}` : e.end,
            title,
            location: e.location,
            meta: metaParts.join(" · "),
            done: e.done,
            raw: i,
          });
        }
      }
    }

    if (filters.우리 && peerId) {
      for (const app of monthAppointments) {
        if (app.day !== day || overlaidAppointmentIds.has(app.id)) continue;
        allDayList.push({
          uid: "us-" + app.id,
          rowKind: "appointment",
          ownerRole: "우리",
          allDay: true,
          sortTime: "",
          startLine: "종일",
          endLine: "",
          title: app.title,
          meta: "공동 약속",
          appointment: app,
        });
      }
    }

    if (filters.너 && peerId) {
      const partnerVisible = sharedItems.filter(
        (sItem) =>
          !overlaidPartnerIds.has(sItem.id) &&
          visibleOn({ ...sItem.body, kind: "event" }, day),
      );
      for (const sItem of partnerVisible) {
        const pe: Entry = { ...sItem.body, kind: "event" };
        const editable = isPartnerDetailEditable(pe);
        const isBusyOnly = !editable;
        const overnight = !!pe.start && !!pe.end && pe.end < pe.start;
        const carried =
          overnight && !occurs(pe, day) && occurs(pe, offset(day, -1));

        if (!pe.start) {
          allDayList.push({
            uid: "peer-" + sItem.id,
            rowKind: "partner",
            ownerRole: "너",
            allDay: true,
            sortTime: "",
            startLine: "종일",
            endLine: "",
            title: pe.title,
            location: isBusyOnly ? undefined : pe.location,
            meta: isBusyOnly ? "바쁨만 공개" : "상세 공개",
            editable,
            shared: sItem,
          });
        } else {
          timedList.push({
            uid: "peer-" + sItem.id,
            rowKind: "partner",
            ownerRole: "너",
            allDay: false,
            sortTime: carried ? "00:00" : pe.start,
            startLine: carried ? `전날 ${pe.start}` : pe.start,
            endLine: overnight && !carried ? `익일 ${pe.end}` : pe.end,
            title: pe.title,
            location: isBusyOnly ? undefined : pe.location,
            meta: isBusyOnly
              ? `바쁨만 공개 · ${formatSharedTime(pe, day)}`
              : "상세 공개",
            editable,
            shared: sItem,
          });
        }
      }
    }

    for (const preview of activePreviews) {
      const ownerRole = targetToFilterKey(preview.draft.target);
      if (!filters[ownerRole] || !previewVisibleOn(preview, day)) continue;
      const d = preview.draft;
      const colorMeta = pastelMeta(d.color);
      const isTimed =
        !d.allDay &&
        ["event", "shift"].includes(d.kind) &&
        Boolean(d.startTime);
      const metaParts = ["미저장 미리보기", formatDraftScheduleSummary(d)];
      if (d.repeat !== "none") metaParts.push(`반복: ${repeatLabel(d.repeat)}`);
      if (d.reminder !== "none")
        metaParts.push(`알림: ${reminderLabel(d.reminder)}`);
      if (colorMeta.value !== "none") metaParts.push(`색상: ${colorMeta.label}`);

      const rowItem: UnifiedDayItem = {
        uid: "preview-" + preview.previewId,
        rowKind: "preview",
        ownerRole,
        allDay: !isTimed,
        sortTime: isTimed ? d.startTime : "",
        startLine: isTimed ? d.startTime : "종일",
        endLine: isTimed
          ? d.endDate > d.startDate
            ? `~${d.endDate.slice(5)} ${d.endTime}`
            : d.endTime
          : d.endDate > d.startDate
            ? `~${d.endDate.slice(5)}`
            : "",
        title: formatPreviewDisplayTitle(d, today),
        location: d.place.trim() || undefined,
        description: d.description.trim() || undefined,
        meta: metaParts.join(" · "),
        customAccent: colorMeta.hex || undefined,
        customBg: colorMeta.soft || undefined,
        preview,
      };

      if (rowItem.allDay) {
        allDayList.push(rowItem);
      } else {
        timedList.push(rowItem);
      }
    }

    timedList.sort((a, b) => a.sortTime.localeCompare(b.sortTime));
    return [...allDayList, ...timedList];
  }, [
    filters,
    items,
    day,
    today,
    peerId,
    monthAppointments,
    sharedItems,
    activePreviews,
    overlaidSelfIds,
    overlaidPartnerIds,
    overlaidAppointmentIds,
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
              setPanelOpen(false);
              setSettings(false);
              openEditor(hydrateDraftFromItem(i), true);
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
    setDrawerOpen(false);
    setPanelOpen(false);
    setCodesOpen(false);
    setPairSheetOpen(false);
    setSettings(false);
    setRoster(false);
    if (kind === "event") {
      openEditor(createEventDraft(day, "나"));
    } else if (kind === "journal" && existingJournalForSelectedDay) {
      openEditor(hydrateDraftFromItem(existingJournalForSelectedDay), true);
    } else {
      openEditor(draftFromEntry(fresh(day, kind)));
    }
  }

  function openRosterMenu() {
    setFabOpen(false);
    setDrawerOpen(false);
    setPanelOpen(false);
    setCodesOpen(false);
    setPairSheetOpen(false);
    setSettings(false);
    setRoster(true);
  }

  const statusLine =
    (Platform.OS === "web"
      ? "이 브라우저에 저장 · 로컬 모드"
      : owner === "local"
        ? "이 기기에 저장 · 로컬 모드"
        : (!online ? "오프라인 · " : "") +
          (pending ? "동기화 대기 " + pending + "건" : "내 캘린더")) +
    (activePreviews.length ? ` · 임시 미리보기 ${activePreviews.length}건` : "") +
    (status ? " · " + status : "");

  const fabBottom = Math.max(insets.bottom, 14) + 6;
  const editorModalSuspended =
    Boolean(partnerAccess.suspended) &&
    isPartnerOriginDraft(editorSession?.draft);
  const editorVisible = Boolean(editorSession) && !editorModalSuspended;
  const isCalendarSurface = !editorVisible && !roster && !settings;
  const canShowUtilitySheets = !editorVisible && !roster;
  const anyOverlayOpen =
    panelOpen ||
    fabOpen ||
    drawerOpen ||
    pickerOpen ||
    pairSheetOpen ||
    codesOpen;
  const lunarText = useMemo(() => formatKoreanLunar(day), [day]);

  return (
    <Page>
      {/* 1. 상단 미니멀 헤더 (로고·콤보 없음, 좌측 햄버거 필터 드로어, 정중앙 YYYY.MM, 우측 톱니바퀴 설정) */}
      <View
        style={{
          height: 50,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 12,
          backgroundColor: c.surface,
          borderBottomWidth: 1,
          borderBottomColor: c.hairline,
          zIndex: 25,
        }}
      >
        <View
          style={{
            width: 44,
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="표시 필터 및 메뉴 열기"
            accessibilityState={{ expanded: drawerOpen }}
            onPress={() => {
              setFabOpen(false);
              setPickerOpen(false);
              setDrawerOpen((v) => !v);
            }}
            style={({ pressed }) => ({
              width: 38,
              height: 38,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor:
                drawerOpen || pressed ? c.paper : "transparent",
            })}
          >
            <HamburgerIcon />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${activeYearNum}년 ${activeMonthNum}월, 연월 선택 열기`}
          onPress={() => {
            setDrawerOpen(false);
            setFabOpen(false);
            setPickerOpen(true);
          }}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            opacity: pressed ? 0.72 : 1,
          })}
        >
          <Text
            style={{
              fontSize: 19,
              lineHeight: 24,
              fontWeight: "700",
              letterSpacing: -0.3,
              color: c.ink,
              fontVariant: ["tabular-nums"],
            }}
          >
            {day.slice(0, 4)}.{day.slice(5, 7)}
          </Text>
          <Text style={{ fontSize: 11, color: c.muted }}>▾</Text>
        </Pressable>

        <View
          style={{
            width: 44,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="설정"
            accessibilityState={{ selected: settings }}
            onPress={() => {
              setDrawerOpen(false);
              setFabOpen(false);
              setPanelOpen(false);
              setPickerOpen(false);
              setPairSheetOpen(false);
              setCodesOpen(false);
              setRoster(false);
              setSettings((v) => !v);
            }}
            style={({ pressed }) => ({
              width: 38,
              height: 38,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor:
                settings || pressed ? c.accentSoft : "transparent",
            })}
          >
            <GearIcon active={settings} />
          </Pressable>
        </View>
      </View>

      {/* 동기화 충돌 해결 배너 (SCR-04) */}
      {conflicts.length > 0 && (
        <View style={{ paddingHorizontal: 12, paddingTop: 8, gap: 8 }}>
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
        </View>
      )}

      {/* 본문: 근무표(SCR-06) / 설정(SCR-03) / 전체폭 무테두리 월간 캘린더(SCR-02) */}
      {roster ? (
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.content}
        >
          <Roster
            signed={Boolean(backend) && owner !== "local" && online}
            month={month}
            items={items}
            save={save}
            close={() => setRoster(false)}
          />
        </ScrollView>
      ) : settings ? (
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.content}
        >
          <View style={s.rowBetween}>
            <Text style={s.title}>설정</Text>
            <Btn
              compact
              tone="outline"
              text="달력으로"
              onPress={() => setSettings(false)}
            />
          </View>

          {/* 계정 및 동기화 (SCR-03) */}
          <View style={[s.section, { padding: 14, gap: 10 }]}>
            <View style={s.rowBetween}>
              <Text style={s.sub}>계정 및 동기화</Text>
              <Text style={s.caption}>{statusLine}</Text>
            </View>
            {owner === "local" ? (
              <Text style={s.muted}>
                {Platform.OS === "web"
                  ? "이 브라우저에 개인 기록을 저장하고 있어요. 계정 연결, 동기화, 기기 알림은 앱에서 지원해요."
                  : "서버 계정을 연결하려면 앱의 Supabase 환경설정이 필요해요. 현재는 이 기기에 저장되는 로컬 모드입니다."}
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

          {/* 공유 캘린더 · 초대 및 공동 약속 관리 (SCR-08) */}
          <View style={[s.section, { padding: 14, gap: 10 }]}>
            <View style={s.rowBetween}>
              <Text style={s.sub}>공유 캘린더 · 공동 약속</Text>
              <Text style={s.caption}>
                {!backend || owner === "local"
                  ? "로컬 모드"
                  : !online
                    ? "오프라인"
                    : peerId
                      ? "1:1 연결됨"
                      : "미연결"}
              </Text>
            </View>
            <Text style={s.muted}>
              {!backend || owner === "local"
                ? "계정을 연결하면 초대 코드로 상대방과 공유 캘린더 및 공동 약속을 함께 관리할 수 있어요."
                : peerId
                  ? "연결된 상대와의 공유 상태 확인, 공동 약속 추가·수정 및 연결 해제를 관리해요."
                  : "1:1 초대 코드를 만들거나 전달받은 코드를 입력해 상대방과 연결해요."}
            </Text>
            {!!pairError && (
              <View style={s.errorBox}>
                <Text style={s.errorText}>{pairError}</Text>
              </View>
            )}
            <View style={s.row}>
              <Btn
                compact
                chosen={!peerId && !!backend && owner !== "local"}
                tone={
                  !peerId && !!backend && owner !== "local"
                    ? "default"
                    : "outline"
                }
                text={
                  peerId
                    ? "1:1 공유 및 공동 약속 관리"
                    : "상대방 초대 · 연결 설정"
                }
                onPress={() => setPairSheetOpen(true)}
              />
            </View>
          </View>

          {/* 근무 코드 사전 관리 */}
          <View style={[s.section, { padding: 14, gap: 10 }]}>
            <View style={s.rowBetween}>
              <Text style={s.sub}>근무 코드 사전</Text>
              <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
                등록 {codeItems.length}개
              </Text>
            </View>
            <Text style={s.muted}>
              자주 쓰는 근무 코드와 시간을 등록해 두면 근무표 첨부에서 바로
              매칭돼요.
            </Text>
            <View style={s.row}>
              <Btn
                compact
                tone="outline"
                text={`근무 코드 사전 (${codeItems.length})`}
                onPress={() => setCodesOpen(true)}
              />
              <Btn
                compact
                tone="outline"
                text="+ 근무코드 추가"
                onPress={() => openEditorForKind("code")}
              />
            </View>
          </View>
        </ScrollView>
      ) : (
        <View
          {...monthSwipeResponder.panHandlers}
          style={{
            flex: 1,
            width: "100%",
            backgroundColor: c.surface,
          }}
        >
          {/* 요일 행 */}
          <View
            style={{
              flexDirection: "row",
              width: "100%",
              paddingVertical: 6,
              borderBottomWidth: 1,
              borderBottomColor: c.hairline,
              backgroundColor: c.surface,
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

          {/* 4 / 5 / 6주 동적 높이 분배 월간 그리드 */}
          <View style={{ flex: 1, width: "100%" }}>
            {grid.weeks.map((week, wIdx) => (
              <View
                key={week[0].date}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  width: "100%",
                  borderBottomWidth: wIdx < grid.weeks.length - 1 ? 1 : 0,
                  borderBottomColor: c.hairline,
                  minHeight: 0,
                }}
              >
                {week.map((cell, col) => {
                  const d = cell.date;
                  const selected = d === day;
                  const isToday = d === today;
                  const layout = weekLayouts[wIdx][col];

                  let circleBg = "transparent";
                  let numColor = !cell.inMonth
                    ? c.adjacent
                    : col === 0
                      ? c.danger
                      : col === 6
                        ? role.나.text
                        : c.ink;

                  if (isToday) {
                    circleBg = c.ink;
                    numColor = "#ffffff";
                  } else if (selected) {
                    circleBg = c.selectedCircle;
                    numColor = c.ink;
                  }

                  return (
                    <Pressable
                      key={d}
                      onPress={() => handleSelectCell(d)}
                      accessibilityRole="button"
                      accessibilityLabel={d}
                      accessibilityState={{ selected }}
                      style={{
                        width: "14.2857%",
                        paddingTop: 3,
                        paddingBottom: 2,
                        overflow: "hidden",
                        backgroundColor: c.surface,
                      }}
                    >
                      <View
                        style={{
                          alignItems: "center",
                          justifyContent: "center",
                          height: 24,
                        }}
                      >
                        <View
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 11,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: circleBg,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              lineHeight: 15,
                              textAlign: "center",
                              fontWeight:
                                isToday || selected
                                  ? "700"
                                  : cell.inMonth
                                    ? "500"
                                    : "400",
                              color: numColor,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            {Number(d.slice(8))}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={{
                          gap: 2,
                          marginTop: 1,
                          minWidth: 0,
                          opacity: cell.inMonth ? 1 : 0.58,
                        }}
                      >
                        {layout.slots.map((slot) => {
                          if (slot.empty) {
                            return (
                              <View
                                key={"empty-" + slot.slotIndex}
                                style={{ height: 14 }}
                              />
                            );
                          }
                          const sw = OWNER_SWATCH[slot.ownerRole];
                          return (
                            <View
                              key={slot.uid + "-" + slot.slotIndex}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                height: 14,
                                marginLeft: slot.contLeft ? 0 : 2,
                                marginRight: slot.contRight ? 0 : 2,
                                paddingHorizontal: slot.showText ? 3 : 0,
                                borderTopLeftRadius: slot.contLeft ? 0 : 3,
                                borderBottomLeftRadius: slot.contLeft ? 0 : 3,
                                borderTopRightRadius: slot.contRight ? 0 : 3,
                                borderBottomRightRadius: slot.contRight ? 0 : 3,
                                borderLeftWidth: slot.contLeft ? 0 : 2,
                                borderLeftColor: slot.customAccent ?? sw.color,
                                backgroundColor: slot.customBg ?? sw.bg,
                                minWidth: 0,
                                overflow: "hidden",
                              }}
                            >
                              {slot.showText && (
                                <Text
                                  numberOfLines={1}
                                  ellipsizeMode="tail"
                                  style={{
                                    flex: 1,
                                    fontSize: 9.5,
                                    lineHeight: 12,
                                    fontWeight: "600",
                                    color: sw.text,
                                    textDecorationLine: slot.done
                                      ? "line-through"
                                      : "none",
                                  }}
                                >
                                  {slot.icon} {slot.label}
                                </Text>
                              )}
                            </View>
                          );
                        })}

                        {layout.overflow > 0 && (
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: 9.5,
                              lineHeight: 11,
                              fontWeight: "700",
                              color: c.muted,
                              paddingHorizontal: 3,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            +{layout.overflow}
                          </Text>
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      )}

      {/* 좌측 에지 고정 80% 전체 높이 슬라이드 인/아웃 드로어 */}
      <LateralDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <View style={{ gap: 6 }}>
          {(["나", "너", "우리"] as const).map((key) => {
            const drawerLabel = key === "너" ? "상대" : key;
            const checked = filters[key];
            const enabledCount =
              (filters.나 ? 1 : 0) +
              (filters.너 ? 1 : 0) +
              (filters.우리 ? 1 : 0);
            const locked = checked && enabledCount <= 1;
            const sw = OWNER_SWATCH[key];

            return (
              <Pressable
                key={key}
                accessibilityRole="checkbox"
                accessibilityLabel={`${drawerLabel} 표시`}
                accessibilityState={{ checked, disabled: locked }}
                aria-checked={checked}
                aria-disabled={locked}
                onPress={() => toggleFilter(key)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  flexWrap: "nowrap",
                  gap: 7,
                  paddingVertical: 8,
                  paddingHorizontal: 4,
                  borderRadius: 8,
                  backgroundColor: pressed ? c.paper : "transparent",
                })}
              >
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 5,
                    borderWidth: checked ? 0 : 1.5,
                    borderColor: c.line,
                    backgroundColor: checked ? sw.color : c.surface,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {checked && (
                    <Text
                      style={{
                        color: "#ffffff",
                        fontSize: 11,
                        fontWeight: "800",
                        lineHeight: 13,
                      }}
                    >
                      ✓
                    </Text>
                  )}
                </View>
                <Text
                  numberOfLines={1}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 13.5,
                    fontWeight: "700",
                    color: c.ink,
                  }}
                >
                  {drawerLabel}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="근무표 첨부"
            onPress={openRosterMenu}
            style={({ pressed }) => ({
              marginTop: 6,
              paddingVertical: 8,
              paddingHorizontal: 4,
              borderRadius: 8,
              backgroundColor: c.accent,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.84 : 1,
            })}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11.5,
                lineHeight: 15,
                fontWeight: "700",
                color: "#ffffff",
              }}
            >
              근무표 첨부
            </Text>
          </Pressable>
        </View>
      </LateralDrawer>

      {/* 중앙 헤더 탭: 연도 / 월 스크롤 휠 바텀 시트 */}
      <YearMonthPickerModal
        key={pickerOpen ? `${activeYearNum}-${activeMonthNum}` : "closed"}
        open={pickerOpen}
        year={activeYearNum}
        month={activeMonthNum}
        currentYear={currentYearNum}
        currentMonth={currentMonthNum}
        onCancel={() => setPickerOpen(false)}
        onConfirm={(nextY, nextM) => {
          const nextMonth = `${nextY}-${String(nextM).padStart(2, "0")}`;
          const validDays = dates(nextMonth);
          const curDateNum = Number(day.slice(8));
          const nextDay = `${nextMonth}-${String(
            Math.min(curDateNum, validDays.length),
          ).padStart(2, "0")}`;
          setDay(nextDay);
          setPickerOpen(false);
          setSettings(false);
          setRoster(false);
        }}
      />

      {/* 3. 날짜 선택 시 ~50% 클린 하단 시트 */}
      <DayPanel
        open={isCalendarSurface && panelOpen}
        expanded={panelExpanded}
        onToggleExpand={setPanelExpanded}
        suspendEscape={
          fabOpen || drawerOpen || pickerOpen || pairSheetOpen || codesOpen
        }
        onClose={() => {
          setPanelOpen(false);
          setPanelExpanded(false);
          setExpandedRowUid(null);
        }}
        headerLeft={
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <Text
              style={{
                fontSize: 17,
                lineHeight: 22,
                fontWeight: "700",
                letterSpacing: -0.2,
                color: c.ink,
                fontVariant: ["tabular-nums"],
              }}
            >
              {formatSheetSolarDate(day)}
            </Text>
            {!!lunarText && (
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 16,
                  fontWeight: "500",
                  color: c.subtle,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {lunarText}
              </Text>
            )}
            {day === today && (
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 16,
                  fontWeight: "700",
                  color: c.accent,
                }}
              >
                오늘
              </Text>
            )}
          </View>
        }
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 14,
            paddingTop: 6,
            paddingBottom: 88,
          }}
        >
          {pairLoading && unifiedDayList.length === 0 ? (
            <View style={{ paddingVertical: 22, paddingHorizontal: 4 }}>
              <Text style={s.muted}>일정을 불러오는 중…</Text>
            </View>
          ) : unifiedDayList.length > 0 ? (
            unifiedDayList.map((row, idx) => {
              const sw = OWNER_SWATCH[row.ownerRole];
              const isExpanded = expandedRowUid === row.uid;
              const isPreview = row.rowKind === "preview";
              const rowBg = isPreview ? (row.customBg ?? "#fffdf7") : sw.bg;
              const barColor = isPreview ? (row.customAccent ?? sw.color) : sw.color;

              return (
                <View
                  key={row.uid}
                  style={{
                    borderRadius: 9,
                    backgroundColor: rowBg,
                    borderWidth: isPreview ? 1 : 0,
                    borderColor: isPreview ? "#ead8b1" : "transparent",
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    marginBottom: idx < unifiedDayList.length - 1 ? 5 : 0,
                    gap: 6,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${row.ownerRole} ${row.title}`}
                    accessibilityState={{ expanded: isExpanded }}
                    aria-expanded={isExpanded}
                    onPress={() =>
                      setExpandedRowUid((prev) =>
                        prev === row.uid ? null : row.uid,
                      )
                    }
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <View style={{ width: 58, gap: 1 }}>
                      <Text
                        style={{
                          fontSize: 12.5,
                          lineHeight: 16,
                          fontWeight: "600",
                          color: row.allDay ? sw.text : c.ink,
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {row.startLine}
                      </Text>
                      {!!row.endLine && (
                        <Text
                          style={{
                            fontSize: 11,
                            lineHeight: 14,
                            color: c.subtle,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {row.endLine}
                        </Text>
                      )}
                    </View>

                    <View
                      style={{
                        width: 2.5,
                        alignSelf: "stretch",
                        minHeight: 18,
                        borderRadius: 1.5,
                        backgroundColor: barColor,
                      }}
                    />

                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <Text
                          numberOfLines={isExpanded ? undefined : 1}
                          style={{
                            flexShrink: 1,
                            fontSize: 14.5,
                            lineHeight: 19,
                            fontWeight: "600",
                            color: "done" in row && row.done ? c.muted : c.ink,
                            textDecorationLine:
                              "done" in row && row.done
                                ? "line-through"
                                : "none",
                          }}
                        >
                          {"done" in row && row.done ? "✓ " : ""}
                          {row.title}
                        </Text>
                        {isPreview && (
                          <View
                            style={{
                              paddingVertical: 1,
                              paddingHorizontal: 6,
                              borderRadius: 999,
                              backgroundColor: "#fae5b8",
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 10.5,
                                fontWeight: "700",
                                color: "#8a5308",
                              }}
                            >
                              미저장 미리보기
                            </Text>
                          </View>
                        )}
                      </View>

                      {(!!row.location || (isExpanded && !!row.meta)) && (
                        <Text
                          numberOfLines={isExpanded ? undefined : 1}
                          style={{
                            fontSize: 12,
                            lineHeight: 16,
                            color: c.subtle,
                          }}
                        >
                          {[row.location, isExpanded ? row.meta : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      )}

                      {isExpanded &&
                        row.rowKind === "preview" &&
                        !!row.description && (
                          <Text
                            style={{
                              fontSize: 12.5,
                              lineHeight: 17,
                              color: c.ink,
                            }}
                          >
                            {row.description}
                          </Text>
                        )}
                    </View>

                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "700",
                        color: sw.text,
                        textAlign: "right",
                        minWidth: 24,
                      }}
                    >
                      {row.ownerRole}
                    </Text>
                  </Pressable>

                  {isExpanded && row.rowKind === "self" && (
                    <DayEntryActions
                      item={row.raw}
                      title={row.title}
                      onToggleTodo={toggleTodoDone}
                      onEdit={editEntryFromPanel}
                      onDelete={confirmDeleteEntry}
                    />
                  )}

                  {isExpanded && row.rowKind === "partner" && row.editable && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        gap: 6,
                        paddingTop: 6,
                        borderTopWidth: 1,
                        borderTopColor: "rgba(27, 27, 45, 0.08)",
                      }}
                    >
                      <Btn
                        compact
                        tone="outline"
                        text="편집"
                        onPress={() => {
                          const partnerDraft = draftFromPartnerItem(
                            row.shared,
                            new Date(),
                            peerId,
                          );
                          if (
                            partnerDraft &&
                            !shouldRevokeOpenEditor(partnerDraft, partnerAccess)
                          ) {
                            setPanelOpen(false);
                            openEditor(partnerDraft, true);
                          }
                        }}
                      />
                    </View>
                  )}

                  {isExpanded && row.rowKind === "appointment" && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        gap: 6,
                        paddingTop: 6,
                        borderTopWidth: 1,
                        borderTopColor: "rgba(27, 27, 45, 0.08)",
                      }}
                    >
                      <Btn
                        compact
                        tone="outline"
                        text="편집"
                        onPress={() => {
                          setPanelOpen(false);
                          openEditor(
                            draftFromAppointment(row.appointment),
                            true,
                          );
                        }}
                      />
                      <Btn
                        compact
                        tone="danger"
                        text="삭제"
                        onPress={() =>
                          alert(
                            "공동 약속을 삭제할까요?",
                            row.appointment.title,
                            [
                              { text: "취소" },
                              {
                                text: "삭제",
                                onPress: () => {
                                  void deleteSharedAppointment(
                                    row.appointment.id,
                                  );
                                },
                              },
                            ],
                          )
                        }
                      />
                    </View>
                  )}

                  {isExpanded && row.rowKind === "preview" && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        gap: 6,
                        paddingTop: 6,
                        borderTopWidth: 1,
                        borderTopColor: "rgba(27, 27, 45, 0.08)",
                      }}
                    >
                      <Btn
                        compact
                        tone="outline"
                        text="편집"
                        onPress={() => openPreviewInEditor(row.preview)}
                      />
                      <Btn
                        compact
                        tone="danger"
                        text="지우기"
                        onPress={() => removePreview(row.preview.previewId)}
                      />
                    </View>
                  )}
                </View>
              );
            })
          ) : (
            <View style={{ paddingVertical: 24, paddingHorizontal: 4 }}>
              <Text style={s.muted}>등록된 일정이 없어요.</Text>
            </View>
          )}
        </ScrollView>
      </DayPanel>

      {/* 기본 달력 하단 중앙 고정 '오늘' 버튼 */}
      {isCalendarSurface && !anyOverlayOpen && (
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: fabBottom + 8,
            alignItems: "center",
            justifyContent: "center",
            zIndex: 18,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="오늘"
            onPress={jumpToToday}
            style={({ pressed }) =>
              ({
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: pressed ? c.pale : c.surface,
                borderWidth: 1,
                borderColor: c.border,
                ...(Platform.OS === "web"
                  ? { boxShadow: "0 4px 14px rgba(27, 27, 45, 0.10)" }
                  : {
                      shadowColor: "#1b1b2d",
                      shadowOffset: { width: 0, height: 3 },
                      shadowOpacity: 0.1,
                      shadowRadius: 8,
                      elevation: 5,
                    }),
              }) as unknown as object
            }
          >
            <Text
              style={{
                fontSize: 13,
                lineHeight: 16,
                fontWeight: "700",
                color: c.ink,
              }}
            >
              오늘
            </Text>
          </Pressable>
        </View>
      )}

      {/* 4. 우측 하단 고정 + 버튼 및 6개 흰색 플로팅 빠른 추가 메뉴 (키보드 Tab/Esc/포커스 복귀 지원) */}
      {isCalendarSurface && (
        <FabQuickActions
          open={fabOpen}
          fabBottom={fabBottom}
          onToggle={() => {
            setDrawerOpen(false);
            setCodesOpen(false);
            setPairSheetOpen(false);
            setFabOpen(true);
          }}
          onClose={() => setFabOpen(false)}
          onSelect={openEditorForKind}
        />
      )}

      {/* 1:1 공유 초대·연결 및 공동 약속 관리 시트 (SCR-08) */}
      <BottomSheet
        open={canShowUtilitySheets && pairSheetOpen}
        suspendEscape={fabOpen || drawerOpen || pickerOpen}
        onClose={() => setPairSheetOpen(false)}
        title="공유 캘린더 · 공동 약속"
        subtitle={`${formatKoreanDay(day)} 기준`}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 16, gap: 14 }}
        >
          <Pair
            key={owner + "-" + day}
            owner={owner}
            date={day}
            online={online}
            tab="우리"
            authority={partnerAuthority}
            previews={activePreviews}
            onOpenCreate={(target) => {
              setPairSheetOpen(false);
              openEditor(createEventDraft(day, target));
            }}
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
                setPairSheetOpen(false);
                openEditor(partnerDraft, true);
              }
            }}
            onEditAppointment={(appt) => {
              setPairSheetOpen(false);
              openEditor(draftFromAppointment(appt), true);
            }}
            onEditPreview={openPreviewInEditor}
            onDeletePreview={removePreview}
          />
        </ScrollView>
      </BottomSheet>

      {/* 근무 코드 사전 시트 */}
      <BottomSheet
        open={canShowUtilitySheets && codesOpen}
        suspendEscape={fabOpen || drawerOpen || pickerOpen}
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
            <Text style={[s.muted, { flex: 1 }]}>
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

      {/* 5. 신규 통합 기록 편집 화면 (SCR-05: 네이티브 전체 화면 Modal, 웹 WebAppFrame 내부 전체 오버레이) */}
      {/* 웹도 Modal(react-native-web)로 띄워 포커스 진입·Tab/Shift+Tab 트랩·Escape(onRequestClose)를 얻고,
          WebAppFrame으로 감싸 데스크톱의 가운데 좁은 프레임 레이아웃을 유지한다. */}
      {editorSession && (
        <Editor
          key={editorSession.key}
          initialDraft={editorSession.draft}
          baselineDraft={editorSession.baselineDraft}
          isEditing={editorSession.isEditing}
          canPersistShared={canPersistShared}
          suspended={editorModalSuspended}
          asModal
          wrapModalContent={(node) =>
            Platform.OS === "web" ? (
              <WebAppFrame>
                <View
                  testID="dayweave-editor-overlay"
                  style={{ flex: 1, backgroundColor: "#ffffff" }}
                >
                  {node}
                </View>
              </WebAppFrame>
            ) : (
              <SafeAreaProvider>
                <SafeAreaView style={{ flex: 1, backgroundColor: "#ffffff" }}>
                  {node}
                </SafeAreaView>
              </SafeAreaProvider>
            )
          }
          onDraftChange={handleEditorDraftChange}
          onSubmitDraft={handleEditorSubmit}
          close={closeActiveEditor}
        />
      )}
    </Page>
  );
}
