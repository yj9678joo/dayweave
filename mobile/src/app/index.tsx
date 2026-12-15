import { useState, useEffect, useRef, useCallback, useMemo } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { CalendarStore, prepareStore } from "../store";
import {
  BottomSheet,
  Btn,
  DayPanel,
  Page,
  Tag,
  YearMonthPickerModal,
  alert,
  c,
  formatKoreanDay,
  role,
  s,
  message,
} from "../ui";
import {
  DEFAULT_FILTERS,
  formatKoreanLunar,
  loadSavedFilters,
  persistFilters,
  summarizeFilters,
  type FilterKey,
  type FilterState,
} from "../lunar";
import { Editor } from "../Editor";
import {
  Pair,
  buildCalendarGridDays,
  formatSharedTime,
  usePairMonthData,
  type Appointment,
  type SharedEntry,
} from "../Pair";
import { Roster } from "../Roster";
import { reminders } from "../reminders";

const KIND_LABEL: Record<Entry["kind"], string> = {
  event: "일정",
  shift: "근무",
  todo: "투두",
  countdown: "디데이",
  journal: "하루 기록",
  code: "근무 코드",
};

const KIND_ICON: Record<Entry["kind"] | "joint", string> = {
  event: "•",
  shift: "◷",
  todo: "☐",
  countdown: "⚑",
  journal: "✎",
  code: "⌘",
  joint: "♥",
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

type GridEventSource = {
  uid: string;
  ownerRole: FilterKey;
  icon: string;
  label: string;
  done?: boolean;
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
      contLeft: boolean;
      contRight: boolean;
      showText: boolean;
    };

type UnifiedDayItem =
  | {
      uid: string;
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
      ownerRole: "너";
      allDay: boolean;
      sortTime: string;
      startLine: string;
      endLine: string;
      title: string;
      location?: string;
      meta: string;
      done?: boolean;
      shared: SharedEntry;
    }
  | {
      uid: string;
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
    };

type FabAction =
  | "journal"
  | "roster"
  | "code"
  | "countdown"
  | "todo"
  | "event";

// Six floating menu rows ordered top-to-bottom so "일정" sits at the bottom closest to the right thumb.
const FAB_MENU_ITEMS: readonly {
  label: string;
  action: FabAction;
}[] = [
  { label: "하루 기록", action: "journal" },
  { label: "근무표 첨부", action: "roster" },
  { label: "근무코드 추가", action: "code" },
  { label: "디데이", action: "countdown" },
  { label: "투두", action: "todo" },
  { label: "일정", action: "event" },
];

function MenuLineIcon({ action }: { action: FabAction }) {
  const stroke = c.accent;
  if (action === "event") {
    // 18x18 calendar outline with header bar + center dot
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
  if (action === "todo") {
    // 18x18 rounded checkbox with crisp L-check stroke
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
    // 18x18 flag pole + pennant outline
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
    // 18x18 clock/tag circle with hands for shift code dictionary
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
  if (action === "roster") {
    // 18x18 table grid outline (2x2 dividers)
    return (
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 3.5,
          borderWidth: 1.6,
          borderColor: stroke,
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            borderBottomWidth: 1.4,
            borderBottomColor: stroke,
          }}
        >
          <View
            style={{
              flex: 1,
              borderRightWidth: 1.4,
              borderRightColor: stroke,
            }}
          />
          <View style={{ flex: 1 }} />
        </View>
        <View style={{ flex: 1, flexDirection: "row" }}>
          <View
            style={{
              flex: 1,
              borderRightWidth: 1.4,
              borderRightColor: stroke,
            }}
          />
          <View style={{ flex: 1 }} />
        </View>
      </View>
    );
  }
  // journal: 18x18 ruled note card outline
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
  // Crisp 22px centered stroke cross inside the 52px circle (rotates 45deg when open)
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
            <Tag who="너" />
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
    [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS),
    [status, setStatus] = useState("");

  const [edit, setEdit] = useState<{ id?: string; body: Entry } | null>(null),
    [roster, setRoster] = useState(false),
    [settings, setSettings] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false),
    [pickerOpen, setPickerOpen] = useState(false),
    [panelOpen, setPanelOpen] = useState(false),
    [panelExpanded, setPanelExpanded] = useState(false),
    [expandedRowUid, setExpandedRowUid] = useState<string | null>(null),
    [fabOpen, setFabOpen] = useState(false),
    [codesOpen, setCodesOpen] = useState(false),
    [pairSheetOpen, setPairSheetOpen] = useState(false);

  const today = ymd(new Date());
  const month = day.slice(0, 7);
  const currentYearNum = Number(today.slice(0, 4));
  const currentMonthNum = Number(today.slice(5, 7));
  const activeYearNum = Number(day.slice(0, 4));
  const activeMonthNum = Number(day.slice(5, 7));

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
        return prev; // Minimum one filter must remain checked
      }
      const next = { ...prev, [target]: !prev[target] };
      void persistFilters(owner, next);
      return next;
    });
  }

  const grid = useMemo(() => buildCalendarGridDays(month), [month]);

  const sharedFilterEnabled = filters.너 || filters.우리;
  const pairMonth = usePairMonthData(
    owner,
    grid.rangeStart,
    grid.rangeEnd,
    online,
    sharedFilterEnabled,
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
    if (
      (!fabOpen && !drawerOpen) ||
      Platform.OS !== "web" ||
      typeof window === "undefined"
    )
      return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setFabOpen(false);
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fabOpen, drawerOpen]);

  function save(rows: { id?: string; body: Entry | null }[]) {
    store.save(rows);
    reload();
    if (online) void sync();
  }

  function toggleTodoDone(itemId: string, entry: Entry) {
    save([{ id: itemId, body: { ...entry, done: !entry.done } }]);
  }

  function editEntryFromPanel(item: Item) {
    setPanelOpen(false);
    setEdit(item);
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
    setEdit(null);
    setRoster(false);
    setFabOpen(false);
    setDrawerOpen(false);
    setExpandedRowUid(null);
    setPanelOpen(true);
  }

  function jumpToToday() {
    const nowStr = ymd(new Date());
    setDay(nowStr);
    setEdit(null);
    setRoster(false);
    setFabOpen(false);
    setDrawerOpen(false);
  }

  const moveMonth = useCallback(
    (delta: number) => {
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
      setEdit(null);
      setRoster(false);
      setFabOpen(false);
      setDrawerOpen(false);
    },
    [],
  );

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
      const { error } = await backend.auth.signOut({ scope: "local" });
      if (error) throw error;
      store.clear();
      await reminders([], "");
    } catch (e) {
      alive.current = true;
      alert("계정", message(e));
    }
  }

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

  // Build unified event sources for month grid (respecting 나 / 너 / 우리 multi-filter + contiguous multi-day / overnight bars)
  const gridSources = useMemo((): GridEventSource[] => {
    const out: GridEventSource[] = [];

    if (filters.나) {
      for (const item of items) {
        if (item.body.kind === "code") continue;
        const e = item.body;
        const overnight = !!e.start && !!e.end && e.end < e.start;
        const multiSpan = e.repeat === "none" && !!e.endDate && e.endDate > e.date;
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

    if (filters.우리 && pairMonth.peer) {
      for (const app of pairMonth.appointments) {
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

    if (filters.너 && pairMonth.peer) {
      for (const sItem of pairMonth.shared) {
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

    out.sort((a, b) => a.startSort.localeCompare(b.startSort));
    return out;
  }, [
    filters.나,
    filters.너,
    filters.우리,
    items,
    today,
    pairMonth.peer,
    pairMonth.appointments,
    pairMonth.shared,
  ]);

  // Compute week-by-week lane layout (max 3 visible slots + +N overflow, preserving contiguous bars across adjacent columns)
  const weekLayouts = useMemo(() => {
    return grid.weeks.map((week) => {
      const weekDates = week.map((cItem) => cItem.date);
      const activePerCol = weekDates.map((d) =>
        gridSources.filter((src) => src.activeOn(d)),
      );

      // Assign stable vertical lane indices across the 7 columns of this week
      const colSlots: (GridEventSource | null)[][] = Array.from(
        { length: 7 },
        () => [],
      );

      for (let col = 0; col < 7; col++) {
        const d = weekDates[col];
        const prevD = col > 0 ? weekDates[col - 1] : "";
        const dayEvents = activePerCol[col];

        // 1. Carry over contiguous events from previous column in the exact same lane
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

        // 2. Place remaining events into the lowest free lane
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
            contLeft,
            contRight,
            // Show actual title at segment start (or week start); continuation cells keep clean contiguous bar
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
      const myVisible = items.filter((i) => visibleOn(i.body, day));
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

    if (filters.우리 && pairMonth.peer) {
      for (const app of pairMonth.appointments) {
        if (app.day !== day) continue;
        allDayList.push({
          uid: "us-" + app.id,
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

    if (filters.너 && pairMonth.peer) {
      const partnerVisible = pairMonth.shared.filter((sItem) =>
        visibleOn({ ...sItem.body, kind: "event" }, day),
      );
      for (const sItem of partnerVisible) {
        const pe: Entry = { ...sItem.body, kind: "event" };
        const isBusyOnly = pe.visibility === "busy" || pe.title === "바쁨";
        const overnight = !!pe.start && !!pe.end && pe.end < pe.start;
        const carried =
          overnight && !occurs(pe, day) && occurs(pe, offset(day, -1));

        if (!pe.start) {
          allDayList.push({
            uid: "peer-" + sItem.id,
            ownerRole: "너",
            allDay: true,
            sortTime: "",
            startLine: "종일",
            endLine: "",
            title: pe.title,
            location: isBusyOnly ? undefined : pe.location,
            meta: isBusyOnly ? "바쁨만 공개" : "상세 공개",
            shared: sItem,
          });
        } else {
          timedList.push({
            uid: "peer-" + sItem.id,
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
            shared: sItem,
          });
        }
      }
    }

    timedList.sort((a, b) => a.sortTime.localeCompare(b.sortTime));
    return [...allDayList, ...timedList];
  }, [
    filters.나,
    filters.너,
    filters.우리,
    items,
    day,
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
    setDrawerOpen(false);
    setPanelOpen(false);
    setCodesOpen(false);
    setPairSheetOpen(false);
    setRoster(false);
    if (kind === "journal" && existingJournalForSelectedDay) {
      setEdit(existingJournalForSelectedDay);
    } else {
      setEdit({ body: fresh(day, kind) });
    }
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  function openRosterFromFab() {
    setFabOpen(false);
    setDrawerOpen(false);
    setPanelOpen(false);
    setCodesOpen(false);
    setPairSheetOpen(false);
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

  const fabBottom = Math.max(insets.bottom, 14) + 6;
  const isMainCalendar = !edit && !roster;
  const showTodayPill = month !== today.slice(0, 7) || day !== today;
  const lunarText = useMemo(() => formatKoreanLunar(day), [day]);

  return (
    <Page>
      {/* 1. 상단 미니멀 헤더 (로고 없음, 좌측 햄버거 필터, 정중앙 YYYY.MM + 필터 요약, 우측 톱니바퀴 계정) */}
      <View
        style={{
          height: 52,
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
        {/* 좌측 영역 (고정폭 84: 진정한 중앙 정렬 보장) */}
        <View
          style={{
            width: 84,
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
              setSettings(false);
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

        {/* 정중앙 YYYY.MM + 필터 요약 (탭 시 연도/월 스크롤 휠 모달) */}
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
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.72 : 1,
          })}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text
              style={{
                fontSize: 18,
                lineHeight: 22,
                fontWeight: "700",
                letterSpacing: -0.3,
                color: c.ink,
                fontVariant: ["tabular-nums"],
              }}
            >
              {day.slice(0, 4)}.{day.slice(5, 7)}
            </Text>
            <Text style={{ fontSize: 11, color: c.muted }}>▾</Text>
          </View>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 11,
              lineHeight: 14,
              fontWeight: "600",
              color: c.muted,
            }}
          >
            {summarizeFilters(filters)}
          </Text>
        </Pressable>

        {/* 우측 영역 (고정폭 84: 맥락적 오늘 버튼 + 우측 톱니바퀴 계정) */}
        <View
          style={{
            width: 84,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 4,
          }}
        >
          {isMainCalendar && showTodayPill && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="오늘로 이동"
              onPress={jumpToToday}
              style={({ pressed }) => ({
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: pressed ? c.accentSoft : c.paper,
                borderWidth: 1,
                borderColor: c.border,
              })}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "700",
                  color: c.accent,
                }}
              >
                오늘
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="계정"
            accessibilityState={{ selected: settings }}
            onPress={() => {
              setDrawerOpen(false);
              setFabOpen(false);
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

      {/* 우측 톱니바퀴: 기존 계정 및 동기화 패널 (SCR-03) */}
      {settings && (
        <View
          style={{
            paddingHorizontal: 14,
            paddingVertical: 12,
            backgroundColor: c.surface,
            borderBottomWidth: 1,
            borderBottomColor: c.border,
            gap: 8,
            zIndex: 24,
          }}
        >
          <View style={s.rowBetween}>
            <Text style={s.sub}>계정 및 동기화</Text>
            <Text style={s.caption}>{statusLine}</Text>
          </View>
          {owner === "local" ? (
            <Text style={s.muted}>
              서버 계정을 연결하려면 앱의 Supabase 환경설정이 필요해요. 현재는 이
              기기에 저장되는 로컬 모드입니다.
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

      {/* 본문: 편집(SCR-05) / 근무표(SCR-06) / 전체폭 무테두리 월간 캘린더(SCR-02) */}
      {edit ? (
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.content}
        >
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
            key={
              (edit.id ?? "new") + "-" + edit.body.kind + "-" + edit.body.date
            }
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
        </ScrollView>
      ) : roster ? (
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.content}
        >
          <Roster
            signed={owner !== "local" && online}
            month={month}
            items={items}
            save={save}
            close={() => setRoster(false)}
          />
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
          {/* 요일 행: 좌우 여백 0, 세로선 없음, 일요일/토요일 색상 구분 */}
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

          {/* 4 / 5 / 6주 동적 높이 분배 월간 그리드 (좌우 패딩 0, 외곽 박스 없음, 세로 테두리 없음) */}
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

                  // 날짜 숫자 원형 규칙:
                  // - 오늘: 채워진 잉크색 원(c.ink) + 흰색 숫자, 테두리(stroke) 없음
                  // - 오늘이 아닌 선택된 날: 채워진 부드러운 회색 원(c.selectedCircle) + 테두리 없음
                  // - 일반 날짜: 인접 월은 흐린 색(c.adjacent), 당월은 일요일/토요일 주말 색 반영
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
                      {/* 상단 중앙 정렬 날짜 숫자 (추가 우측/하단 테두리 없음) */}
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

                      {/* 최대 3개 한 줄 제목 칩 (연속 일정 바 연결 + 역할 색 + 종류 아이콘) 및 +N */}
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
                                borderLeftColor: sw.color,
                                backgroundColor: sw.bg,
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

      {/* 좌측 햄버거 드롭다운/드로어: 나 / 너 / 우리 다중 체크박스(최소 1개 유지) + 공유 연결 · 근무코드 사전 접근 */}
      {drawerOpen && (
        <View
          style={[
            StyleSheet.absoluteFill,
            { zIndex: 45, flexDirection: "row" },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="필터 메뉴 닫기"
            onPress={() => setDrawerOpen(false)}
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "rgba(27, 27, 45, 0.22)" },
            ]}
          />
          <View
            style={{
              marginTop: 54,
              marginLeft: 10,
              alignSelf: "flex-start",
              width: 244,
              borderRadius: 16,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              padding: 12,
              gap: 10,
            }}
          >
            <Text style={s.groupLabel}>캘린더 표시 필터</Text>

            <View style={{ gap: 4 }}>
              {(
                [
                  {
                    key: "나" as const,
                    desc: "내 일정 · 근무 · 할 일 · 기록",
                  },
                  {
                    key: "너" as const,
                    desc: "상대가 공개한 일정",
                  },
                  {
                    key: "우리" as const,
                    desc: "함께 잡은 공동 약속",
                  },
                ]
              ).map(({ key, desc }) => {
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
                    accessibilityLabel={`${key} 표시`}
                    accessibilityState={{ checked, disabled: locked }}
                    aria-checked={checked}
                    aria-disabled={locked}
                    onPress={() => toggleFilter(key)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      paddingVertical: 8,
                      paddingHorizontal: 8,
                      borderRadius: 10,
                      backgroundColor: pressed ? c.paper : "transparent",
                    })}
                  >
                    <View
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 6,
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
                            fontSize: 12,
                            fontWeight: "800",
                            lineHeight: 14,
                          }}
                        >
                          ✓
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "700",
                          color: c.ink,
                        }}
                      >
                        {key}
                      </Text>
                      <Text style={s.caption} numberOfLines={1}>
                        {desc}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={s.divider} />

            {/* 기존 보조 경로 보존: 이전/다음 월 버튼 접근성, 공유 연결·공동 약속, 근무 코드 사전 */}
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <Btn
                  full
                  compact
                  tone="outline"
                  text="‹ 이전 달"
                  accessibilityLabel="이전 달"
                  onPress={() => moveMonth(-1)}
                />
                <Btn
                  full
                  compact
                  tone="outline"
                  text="다음 달 ›"
                  accessibilityLabel="다음 달"
                  onPress={() => moveMonth(1)}
                />
              </View>

              <Btn
                compact
                tone="outline"
                text={
                  pairMonth.peer
                    ? "1:1 공유 및 공동 약속 관리"
                    : "상대방 초대 · 연결 설정"
                }
                onPress={() => {
                  setDrawerOpen(false);
                  setPanelOpen(false);
                  setPairSheetOpen(true);
                }}
              />

              <Btn
                compact
                tone="outline"
                text={`근무 코드 사전 (${codeItems.length})`}
                onPress={() => {
                  setDrawerOpen(false);
                  setPanelOpen(false);
                  setCodesOpen(true);
                }}
              />
            </View>
          </View>
        </View>
      )}

      {/* 중앙 헤더 탭: 연도 / 월 스크롤 휠 모달 */}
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
          setEdit(null);
          setRoster(false);
        }}
      />

      {/* 3. 날짜 선택 시 ~50% 하단 일간 패널 (위쪽 달력은 계속 터치 가능, 드래그 확장/닫기 지원) */}
      <DayPanel
        open={isMainCalendar && panelOpen}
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
          <View style={{ gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={s.title}>{formatKoreanDay(day)}</Text>
              {day === today && (
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: c.ink,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: "#ffffff",
                    }}
                  >
                    오늘
                  </Text>
                </View>
              )}
            </View>
            <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
              {lunarText ? `${day} · ${lunarText}` : day}
            </Text>
          </View>
        }
        headerRight={
          (filters.너 || filters.우리) && (
            <Btn
              compact
              tone="outline"
              text={
                !backend || owner === "local"
                  ? "공유 안내"
                  : !pairMonth.peer
                    ? "초대·연결"
                    : filters.우리
                      ? "+ 공동 약속"
                      : "연결 관리"
              }
              onPress={() => setPairSheetOpen(true)}
            />
          )
        }
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 14,
            paddingTop: 10,
            paddingBottom: 88, // FAB와 겹치지 않도록 충분한 하단 여백 확보
            gap: 8,
          }}
        >
          {/* 공유 데이터 로딩 / 오류 / 미연결 안내 */}
          {sharedFilterEnabled && pairMonth.loading && (
            <View style={s.noticeBox}>
              <Text style={s.caption}>공유 일정을 불러오는 중…</Text>
            </View>
          )}

          {sharedFilterEnabled && !!pairMonth.error && (
            <View style={s.errorBox}>
              <Text style={s.errorText}>{pairMonth.error}</Text>
            </View>
          )}

          {sharedFilterEnabled &&
            !pairMonth.loading &&
            !pairMonth.error &&
            (!backend || owner === "local" || !online || !pairMonth.peer) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="공유 연결 안내 열기"
                onPress={() => setPairSheetOpen(true)}
                style={{
                  paddingVertical: 9,
                  paddingHorizontal: 12,
                  borderRadius: 10,
                  backgroundColor: c.paper,
                  borderWidth: 1,
                  borderColor: c.border,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <Text style={[s.caption, { flex: 1 }]}>
                  {!backend || owner === "local"
                    ? "로컬 모드에서는 내 일정만 표시돼요."
                    : !online
                      ? "오프라인 상태예요. 연결 시 너·우리 일정을 불러와요."
                      : "아직 연결된 상대가 없어요. 초대 코드로 1:1 연결해 보세요."}
                </Text>
                <Text
                  style={{ fontSize: 12, fontWeight: "700", color: c.accent }}
                >
                  설정 ›
                </Text>
              </Pressable>
            )}

          {/* 종일 먼저 → 시간순 일간 목록 (좌측 시작/종료, 우측 제목·선택 장소·소유자 배지, 역할 배경 틴트) */}
          {unifiedDayList.length > 0 ? (
            unifiedDayList.map((row) => {
              const sw = OWNER_SWATCH[row.ownerRole];
              const isExpanded = expandedRowUid === row.uid;

              return (
                <View
                  key={row.uid}
                  style={{
                    borderRadius: 12,
                    backgroundColor: sw.bg,
                    borderLeftWidth: 3.5,
                    borderLeftColor: sw.color,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    gap: 8,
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
                    {/* 좌측 시작 / 종료 시각 열 */}
                    <View
                      style={{
                        width: 66,
                        gap: 1,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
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
                            color: c.muted,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {row.endLine}
                        </Text>
                      )}
                    </View>

                    {/* 우측 제목 · 장소(선택) · 주체 이름(나/너/우리) */}
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <Text
                          numberOfLines={isExpanded ? undefined : 1}
                          style={{
                            flex: 1,
                            fontSize: 15,
                            fontWeight: "700",
                            color: row.done ? c.muted : c.ink,
                            textDecorationLine: row.done
                              ? "line-through"
                              : "none",
                          }}
                        >
                          {row.done ? "✓ " : ""}
                          {row.title}
                        </Text>
                        <Tag who={row.ownerRole} />
                      </View>

                      {(!!row.location || isExpanded) && (
                        <Text
                          numberOfLines={isExpanded ? undefined : 1}
                          style={{
                            fontSize: 12,
                            color: c.muted,
                          }}
                        >
                          {[row.location, isExpanded ? row.meta : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      )}
                    </View>
                  </Pressable>

                  {/* 행 탭 시 형제(sibling) 영역으로 상세 액션 노출 (버튼 중첩 방지) */}
                  {isExpanded && row.ownerRole === "나" && (
                    <DayEntryActions
                      item={row.raw}
                      title={row.title}
                      onToggleTodo={toggleTodoDone}
                      onEdit={editEntryFromPanel}
                      onDelete={confirmDeleteEntry}
                    />
                  )}

                  {isExpanded && row.ownerRole === "우리" && (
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
                        text="공동 약속 수정 · 삭제"
                        onPress={() => setPairSheetOpen(true)}
                      />
                    </View>
                  )}
                </View>
              );
            })
          ) : (
            <View
              style={{
                paddingVertical: 26,
                paddingHorizontal: 14,
                alignItems: "center",
                gap: 4,
              }}
            >
              <Text style={[s.body, { fontWeight: "600", color: c.muted }]}>
                선택한 날에 표시할 일정이 없어요.
              </Text>
              <Text style={s.caption}>
                우측 하단 + 버튼으로 {formatKoreanDay(day)} 기록을 추가해 보세요.
              </Text>
            </View>
          )}
        </ScrollView>
      </DayPanel>

      {/* 4. 우측 하단 고정 + 버튼(메인 달력과 일간 패널 위 동일한 좌표 정렬) 및 6개 흰색 플로팅 메뉴 */}
      {isMainCalendar && (
        <>
          {fabOpen && (
            <View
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
                accessibilityRole="button"
                accessibilityLabel="추가 메뉴 닫기"
                onPress={() => setFabOpen(false)}
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: "rgba(27, 27, 45, 0.18)" },
                ]}
              />
              {/* 6개 아이콘-라벨 행, 부제·헤더·구분선 없음, 엄지에서 가장 가까운 맨 아래에 '일정' 배치 */}
              <View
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
                {FAB_MENU_ITEMS.map((menu) => (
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
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      paddingVertical: 9,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      backgroundColor: pressed ? c.accentSoft : "transparent",
                    })}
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

          {/* 고정 우측 하단 + 버튼 (DayPanel zIndex 20보다 위인 zIndex 52, 중앙 정밀 정렬) */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fabOpen ? "추가 메뉴 닫기" : "빠른 추가 열기"}
            accessibilityState={{ expanded: fabOpen }}
            onPress={() => {
              setDrawerOpen(false);
              setCodesOpen(false);
              setPairSheetOpen(false);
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
              zIndex: 52,
              opacity: pressed ? 0.88 : 1,
            })}
          >
            <FabPlusGlyph open={fabOpen} />
          </Pressable>
        </>
      )}

      {/* 1:1 공유 초대·연결 및 공동 약속 관리 시트 (SCR-08 보존) */}
      <BottomSheet
        open={isMainCalendar && pairSheetOpen}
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
            showPeer={filters.너}
            showJoint
            onSyncChange={() => {
              void pairMonth.refresh();
            }}
          />
        </ScrollView>
      </BottomSheet>

      {/* 근무 코드 사전 시트 보존 */}
      <BottomSheet
        open={isMainCalendar && codesOpen}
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
    </Page>
  );
}
