import { dates, offset, occurs, visibleOn, type Entry, type Kind } from "./domain";
import type { RoleKey } from "./ui";

export type ReminderOption =
  | "none"
  | "start"
  | "5m"
  | "10m"
  | "30m"
  | "1h"
  | "1d";

export type PastelColorKey =
  | "none"
  | "sky"
  | "peach"
  | "mint"
  | "lavender"
  | "butter"
  | "rose";

export type EventDraft = {
  id?: string;
  previewId?: string;
  source: "new" | "self" | "partner" | "appointment";
  target: RoleKey;
  kind: Kind;
  title: string;
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  repeat: Entry["repeat"];
  reminder: ReminderOption;
  color: PastelColorKey;
  place: string;
  description: string;
  visibility: Entry["visibility"];
  done?: boolean;
  mood?: string;
  intensity?: string;
  imported?: boolean;
  partnerPeerId?: string;
};

export type SessionPreview = {
  previewId: string;
  originId?: string;
  originSource: EventDraft["source"];
  originPeerId?: string;
  draft: EventDraft;
  reason: string;
  updatedAt: number;
};

export type PartnerAccessSnapshot = {
  loaded: boolean;
  suspended?: boolean;
  peerId: string;
  shared: { id: string; body: Entry }[];
  error?: string;
};

export type SharedAppointmentRow = {
  id: string;
  day: string;
  title: string;
};

export type PartnerQueryResult<T = unknown> = {
  data?: T | null;
  error?: unknown;
};

export type PartnerBackendLike = {
  from: (table: string) => any;
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<PartnerQueryResult<any>>;
};

export type PartnerAuthorityState = {
  snapshot: PartnerAccessSnapshot;
  appointments: SharedAppointmentRow[];
  appointmentsDate: string;
  uiError: string;
};

export type PartnerAuthority = {
  getState: () => PartnerAuthorityState;
  getSnapshot: () => PartnerAccessSnapshot;
  subscribe: (listener: (state: PartnerAuthorityState) => void) => () => void;
  attachView: (date: string) => symbol;
  detachView: (token: symbol) => void;
  refresh: (options?: {
    date?: string;
    viewToken?: symbol;
    online?: boolean;
  }) => Promise<PartnerAuthorityState>;
  confirmUnlink: () => PartnerAuthorityState;
  runAction: <T = unknown>(
    fn: () => PromiseLike<PartnerQueryResult<T>>,
    options?: {
      date?: string;
      viewToken?: symbol;
      unlink?: boolean;
      onSuccess?: (data: T | null) => void;
    },
  ) => Promise<{ ok: true; data: T | null } | { ok: false; error: unknown }>;
  activate: () => void;
  dispose: () => void;
};

export type ManagedEditorSession = {
  key: string;
  baselineDraft: EventDraft;
  draft: EventDraft;
  isEditing: boolean;
};

export type PartnerEditorState = {
  active: ManagedEditorSession | null;
  suspendedPartner: ManagedEditorSession | null;
};

export type PersistenceClassification =
  | {
      mode: "self-entry";
      nonPersistent: false;
      unsupportedFields: string[];
      notice: "";
    }
  | {
      mode: "shared-appointment";
      nonPersistent: false;
      unsupportedFields: string[];
      notice: "";
    }
  | {
      mode: "session-preview";
      nonPersistent: true;
      unsupportedFields: string[];
      notice: string;
    };

export type EditorSubmitResult =
  | {
      mode: "self-entry";
      id?: string;
      entry: Entry;
      draft: EventDraft;
    }
  | {
      mode: "shared-appointment";
      id?: string;
      appointment: { day: string; title: string };
      draft: EventDraft;
    }
  | {
      mode: "session-preview";
      draft: EventDraft;
      reason: string;
      unsupportedFields: string[];
    };

export const REPEAT_OPTIONS: {
  value: Entry["repeat"];
  label: string;
}[] = [
  { value: "none", label: "반복 없음" },
  { value: "daily", label: "매일" },
  { value: "weekly", label: "매주" },
  { value: "monthly", label: "매월" },
];

export const REMINDER_OPTIONS: {
  value: ReminderOption;
  label: string;
  persistent: boolean;
}[] = [
  { value: "none", label: "알림 없음", persistent: true },
  { value: "start", label: "일정 시작 시간", persistent: true },
  { value: "5m", label: "5분 전", persistent: false },
  { value: "10m", label: "10분 전", persistent: false },
  { value: "30m", label: "30분 전", persistent: false },
  { value: "1h", label: "1시간 전", persistent: false },
  { value: "1d", label: "1일 전", persistent: false },
];

export const PASTEL_COLORS: {
  value: PastelColorKey;
  label: string;
  hex: string;
  soft: string;
}[] = [
  { value: "none", label: "색상 없음", hex: "", soft: "" },
  { value: "sky", label: "하늘", hex: "#8CC8FA", soft: "#EFF7FE" },
  { value: "peach", label: "살구", hex: "#F7B38B", soft: "#FFF5EE" },
  { value: "mint", label: "민트", hex: "#8FD6B2", soft: "#EFFAF4" },
  { value: "lavender", label: "라벤더", hex: "#B7A8F5", soft: "#F4F2FE" },
  { value: "butter", label: "버터", hex: "#EACA69", soft: "#FDF9EA" },
  { value: "rose", label: "로즈", hex: "#F0A6B8", soft: "#FEF2F5" },
];

export const VISIBILITY_OPTIONS: {
  value: Entry["visibility"];
  label: string;
  detail: string;
}[] = [
  { value: "private", label: "비공개", detail: "나만 볼 수 있어요" },
  {
    value: "busy",
    label: "바쁨만 공개",
    detail: "상대에게 시간대와 ‘바쁨’만 표시돼요",
  },
  {
    value: "detail",
    label: "상세 공개",
    detail: "상대에게 제목과 시간이 함께 공개돼요",
  },
];

export const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: "event", label: "일정" },
  { value: "shift", label: "근무" },
  { value: "todo", label: "투두" },
  { value: "countdown", label: "디데이" },
  { value: "journal", label: "하루 기록" },
  { value: "code", label: "근무 코드" },
];

export const HOURS = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, "0"),
);

export const MINUTES = Array.from({ length: 60 }, (_, i) =>
  String(i).padStart(2, "0"),
);

export const TIME_PICKER_ITEM_HEIGHT = 44;
export const TIME_PICKER_VIEWPORT_HEIGHT = 220;
export const TIME_PICKER_VERTICAL_PADDING =
  (TIME_PICKER_VIEWPORT_HEIGHT - TIME_PICKER_ITEM_HEIGHT) / 2;

export function timePickerCenterOffset(
  index: number,
  totalItems: number,
  itemHeight = TIME_PICKER_ITEM_HEIGHT,
  viewportHeight = TIME_PICKER_VIEWPORT_HEIGHT,
  verticalPadding = TIME_PICKER_VERTICAL_PADDING,
): number {
  if (totalItems <= 0) return 0;
  const clampedIndex = Math.max(0, Math.min(totalItems - 1, index));
  const contentHeight = totalItems * itemHeight + verticalPadding * 2;
  const maxOffset = Math.max(0, contentHeight - viewportHeight);
  const rawOffset =
    verticalPadding +
    clampedIndex * itemHeight +
    itemHeight / 2 -
    viewportHeight / 2;
  return Math.max(0, Math.min(maxOffset, rawOffset));
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidYmd(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    +value.slice(5, 7) >= 1 &&
    +value.slice(5, 7) <= 12 &&
    dates(value.slice(0, 7)).includes(value)
  );
}

export function defaultTimeRange(day: string, now: Date = new Date()) {
  const startHour = Math.min(23, Math.max(0, now.getHours() + 1));
  const endHour = (startHour + 1) % 24;
  return {
    startDate: day,
    endDate: endHour === 0 ? offset(day, 1) : day,
    startTime: String(startHour).padStart(2, "0") + ":00",
    endTime: String(endHour).padStart(2, "0") + ":00",
  };
}

export function formatKoreanDate(day: string) {
  if (!isValidYmd(day)) return day;
  const d = new Date(day + "T12:00:00");
  const y = day.slice(0, 4);
  const m = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  return `${y}. ${m}. ${date}. (${WEEKDAYS[d.getDay()]})`;
}

export function formatKoreanMeridiem(hm: string) {
  if (!TIME_RE.test(hm)) return hm;
  const hour = Number(hm.slice(0, 2));
  const min = hm.slice(3, 5);
  const period = hour < 12 ? "오전" : "오후";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${period} ${h12}:${min}`;
}

export function repeatLabel(value: Entry["repeat"]) {
  return REPEAT_OPTIONS.find((o) => o.value === value)?.label ?? "반복 없음";
}

export function reminderLabel(value: ReminderOption) {
  return REMINDER_OPTIONS.find((o) => o.value === value)?.label ?? "알림 없음";
}

export function pastelMeta(value: PastelColorKey) {
  return PASTEL_COLORS.find((o) => o.value === value) ?? PASTEL_COLORS[0];
}

export function visibilityLabel(value: Entry["visibility"]) {
  return VISIBILITY_OPTIONS.find((o) => o.value === value)?.label ?? "비공개";
}

export function kindLabel(value: Kind) {
  return KIND_OPTIONS.find((o) => o.value === value)?.label ?? "일정";
}

export function createEventDraft(
  day: string,
  target: RoleKey = "나",
  now: Date = new Date(),
): EventDraft {
  const window = defaultTimeRange(day, now);
  return {
    source: "new",
    target,
    kind: "event",
    title: "",
    allDay: false,
    startDate: window.startDate,
    endDate: window.endDate,
    startTime: window.startTime,
    endTime: window.endTime,
    repeat: "none",
    reminder: "none",
    color: "none",
    place: "",
    description: "",
    visibility: "private",
  };
}

export function draftFromEntry(
  entry: Entry,
  options?: { id?: string; now?: Date; defaultTarget?: RoleKey },
): EventDraft {
  const id = options?.id;
  const now = options?.now ?? new Date();
  const fallback = defaultTimeRange(entry.date, now);
  const hasTimes = Boolean(entry.start || entry.end);
  const isFreshNewEvent =
    !id &&
    entry.kind === "event" &&
    !hasTimes &&
    !entry.title &&
    entry.repeat === "none" &&
    !entry.remind;

  const allDay = isFreshNewEvent ? false : !hasTimes;
  const startTime = hasTimes ? entry.start : fallback.startTime;
  const endTime = hasTimes ? entry.end : fallback.endTime;
  const endDate = hasTimes
    ? entry.end && entry.start && entry.end < entry.start
      ? offset(entry.date, 1)
      : entry.date
    : isFreshNewEvent
      ? fallback.endDate
      : entry.date;

  return {
    id,
    source: id ? "self" : "new",
    target:
      entry.kind === "event" ? (options?.defaultTarget ?? "나") : "나",
    kind: entry.kind,
    title: entry.title,
    allDay,
    startDate: entry.date,
    endDate,
    startTime,
    endTime,
    repeat: entry.repeat ?? "none",
    reminder: entry.remind ? "start" : "none",
    color: "none",
    place: "",
    description: "",
    visibility: entry.visibility ?? "private",
    done: entry.done,
    mood: entry.mood,
    intensity: entry.intensity,
    imported: entry.imported,
  };
}

export function isPartnerDetailEditable(
  body: Pick<Entry, "title"> & Partial<Pick<Entry, "visibility">>,
) {
  if (body.visibility === "busy") return false;
  if (body.visibility === "detail") return true;
  const trimmed = body.title.trim();
  return trimmed.length > 0 && trimmed !== "바쁨";
}

export function draftFromPartnerItem(
  item: { id: string; body: Entry },
  now: Date = new Date(),
  peerId?: string,
): EventDraft | null {
  if (!isPartnerDetailEditable(item.body)) return null;
  const fallback = defaultTimeRange(item.body.date, now);
  const hasTimes = Boolean(item.body.start || item.body.end);
  const endDate =
    hasTimes &&
    item.body.end &&
    item.body.start &&
    item.body.end < item.body.start
      ? offset(item.body.date, 1)
      : item.body.date;
  return {
    id: item.id,
    source: "partner",
    target: "상대",
    kind: "event",
    title: item.body.title,
    allDay: !hasTimes,
    startDate: item.body.date,
    endDate,
    startTime: hasTimes ? item.body.start : fallback.startTime,
    endTime: hasTimes ? item.body.end : fallback.endTime,
    repeat: item.body.repeat ?? "none",
    reminder: "none",
    color: "none",
    place: "",
    description: "",
    visibility: "detail",
    partnerPeerId: peerId || undefined,
  };
}

export function isPartnerOriginDraft(
  draft: Pick<EventDraft, "source"> | null | undefined,
): boolean {
  return Boolean(draft && draft.source === "partner");
}

export function isPartnerOriginPreview(preview: SessionPreview): boolean {
  return (
    preview.originSource === "partner" || preview.draft.source === "partner"
  );
}

export function lockPartnerOriginDraft(draft: EventDraft): EventDraft {
  if (draft.source !== "partner") return draft;
  return {
    ...draft,
    source: "partner",
    target: "상대",
    kind: "event",
  };
}

export function normalizeDraftTargetChange(draft: EventDraft): EventDraft {
  if (draft.source === "partner") {
    return lockPartnerOriginDraft(draft);
  }
  if (draft.source === "self" && draft.target !== "나") {
    return { ...draft, id: undefined, source: "new" };
  }
  if (draft.source === "appointment" && draft.target !== "우리") {
    return { ...draft, id: undefined, source: "new" };
  }
  return draft;
}

export function hasPartnerDetailAccess(
  originId: string | undefined,
  originPeerId: string | undefined,
  snapshot: PartnerAccessSnapshot,
): boolean {
  if (!originId) return false;
  if (snapshot.suspended) return false;
  if (!snapshot.loaded) return true;
  if (!snapshot.peerId) return false;
  if (originPeerId && originPeerId !== snapshot.peerId) return false;
  const live = snapshot.shared.find((row) => row.id === originId);
  if (!live) return false;
  return isPartnerDetailEditable(live.body);
}

export function reconcilePartnerOriginPreviews(
  previews: SessionPreview[],
  snapshot: PartnerAccessSnapshot,
): SessionPreview[] {
  if (!snapshot.loaded || snapshot.suspended) {
    return previews;
  }
  let changed = false;
  const next: SessionPreview[] = [];
  for (const p of previews) {
    if (!isPartnerOriginPreview(p)) {
      next.push(p);
      continue;
    }
    const originId = p.originId ?? p.draft.id;
    const originPeerId = p.originPeerId ?? p.draft.partnerPeerId;
    if (!hasPartnerDetailAccess(originId, originPeerId, snapshot)) {
      changed = true;
      continue;
    }
    const resolvedPeer = snapshot.peerId || originPeerId;
    if (
      p.originSource !== "partner" ||
      p.originId !== originId ||
      p.originPeerId !== resolvedPeer ||
      p.draft.source !== "partner" ||
      p.draft.target !== "상대" ||
      p.draft.kind !== "event" ||
      p.draft.partnerPeerId !== resolvedPeer
    ) {
      changed = true;
      next.push({
        ...p,
        originId,
        originSource: "partner",
        originPeerId: resolvedPeer,
        draft: {
          ...lockPartnerOriginDraft(p.draft),
          id: originId,
          partnerPeerId: resolvedPeer,
        },
      });
    } else {
      next.push(p);
    }
  }
  return changed ? next : previews;
}

export function visiblePreviewsForPartnerSnapshot(
  previews: SessionPreview[],
  snapshot?: PartnerAccessSnapshot,
): SessionPreview[] {
  if (!snapshot) return previews;
  if (snapshot.suspended) {
    const filtered = previews.filter((p) => !isPartnerOriginPreview(p));
    return filtered.length === previews.length ? previews : filtered;
  }
  return reconcilePartnerOriginPreviews(previews, snapshot);
}

export function shouldRevokeOpenEditor(
  draft: EventDraft | null | undefined,
  snapshot: PartnerAccessSnapshot,
): boolean {
  if (!draft || !isPartnerOriginDraft(draft)) return false;
  return !hasPartnerDetailAccess(draft.id, draft.partnerPeerId, snapshot);
}

function isPartnerEditorSession(
  session: ManagedEditorSession | null | undefined,
): boolean {
  return Boolean(
    session &&
      (isPartnerOriginDraft(session.draft) ||
        isPartnerOriginDraft(session.baselineDraft)),
  );
}

function makeEditorKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function reconcileEditorWithPartnerSnapshot(
  state: PartnerEditorState,
  snapshot: PartnerAccessSnapshot,
  nextKey: () => string = makeEditorKey,
): PartnerEditorState {
  if (snapshot.suspended) {
    if (isPartnerEditorSession(state.active)) {
      return {
        active: null,
        suspendedPartner: state.active,
      };
    }
    return state;
  }

  if (!snapshot.loaded) {
    return state;
  }

  let nextActive = state.active;
  let nextSuspended = state.suspendedPartner;

  if (nextActive && isPartnerEditorSession(nextActive)) {
    const originId = nextActive.draft.id ?? nextActive.baselineDraft.id;
    const originPeer =
      nextActive.draft.partnerPeerId ?? nextActive.baselineDraft.partnerPeerId;
    if (!hasPartnerDetailAccess(originId, originPeer, snapshot)) {
      nextActive = null;
      nextSuspended = null;
    } else {
      const resolvedPeer = snapshot.peerId || originPeer;
      if (
        nextActive.draft.partnerPeerId !== resolvedPeer ||
        nextActive.baselineDraft.partnerPeerId !== resolvedPeer
      ) {
        nextActive = {
          ...nextActive,
          baselineDraft: {
            ...lockPartnerOriginDraft(nextActive.baselineDraft),
            id: originId,
            partnerPeerId: resolvedPeer,
          },
          draft: {
            ...lockPartnerOriginDraft(nextActive.draft),
            id: originId,
            partnerPeerId: resolvedPeer,
          },
        };
      }
      nextSuspended = null;
    }
    return { active: nextActive, suspendedPartner: nextSuspended };
  }

  if (nextSuspended) {
    const originId = nextSuspended.draft.id ?? nextSuspended.baselineDraft.id;
    const originPeer =
      nextSuspended.draft.partnerPeerId ??
      nextSuspended.baselineDraft.partnerPeerId;
    if (!hasPartnerDetailAccess(originId, originPeer, snapshot)) {
      return { active: nextActive, suspendedPartner: null };
    }
    const resolvedPeer = snapshot.peerId || originPeer;
    const restored: ManagedEditorSession = {
      ...nextSuspended,
      key: nextKey(),
      baselineDraft: {
        ...lockPartnerOriginDraft(nextSuspended.baselineDraft),
        id: originId,
        partnerPeerId: resolvedPeer,
      },
      draft: {
        ...lockPartnerOriginDraft(nextSuspended.draft),
        id: originId,
        partnerPeerId: resolvedPeer,
      },
    };
    if (!nextActive) {
      return { active: restored, suspendedPartner: null };
    }
    return { active: nextActive, suspendedPartner: restored };
  }

  return state;
}

function formatAuthorityError(e: unknown): string {
  return typeof e === "object" && e && "message" in e
    ? String((e as { message: unknown }).message)
    : String(e);
}

async function safePartnerCall<T>(
  fn: () => PromiseLike<PartnerQueryResult<T>>,
): Promise<{ data: T | null; error: unknown }> {
  try {
    const res = await fn();
    return {
      data: (res?.data ?? null) as T | null,
      error: res?.error ?? null,
    };
  } catch (error) {
    return { data: null, error };
  }
}

export function createPartnerAuthority(
  owner: string,
  getBackend: () => PartnerBackendLike | null,
): PartnerAuthority {
  const isLocal = !getBackend() || owner === "local";
  let state: PartnerAuthorityState = {
    snapshot: {
      loaded: isLocal,
      suspended: false,
      peerId: "",
      shared: [],
    },
    appointments: [],
    appointmentsDate: "",
    uiError: "",
  };
  let seq = 0;
  let disposed = false;
  let activeView: { token: symbol; date: string } | null = null;
  let pendingList: { date: string } | null = null;
  let inFlightInitiator: symbol | null = null;
  const listeners = new Set<(next: PartnerAuthorityState) => void>();

  function commit(next: PartnerAuthorityState) {
    if (next.snapshot.peerId !== state.snapshot.peerId) pendingList = null;
    state = next;
    for (const listener of [...listeners]) {
      if (!disposed) listener(state);
    }
  }

  function attachView(date: string): symbol {
    const token = Symbol("pair-view");
    pendingList = null;
    activeView = { token, date };
    return token;
  }

  function detachView(token: symbol) {
    if (activeView?.token === token) {
      pendingList = null;
      activeView = null;
      if (inFlightInitiator === token) {
        seq++;
        inFlightInitiator = null;
      }
    }
  }

  function confirmUnlink(): PartnerAuthorityState {
    if (disposed) return state;
    seq++;
    inFlightInitiator = null;
    commit({
      snapshot: {
        loaded: true,
        suspended: false,
        peerId: "",
        shared: [],
      },
      appointments: [],
      appointmentsDate: activeView?.date ?? state.appointmentsDate,
      uiError: "",
    });
    return state;
  }

  async function refresh(options?: {
    date?: string;
    viewToken?: symbol;
    online?: boolean;
  }): Promise<PartnerAuthorityState> {
    const api = getBackend();
    if (disposed || !api || owner === "local") return state;
    if (options?.online === false) return state;
    if (options?.viewToken && activeView?.token !== options.viewToken) {
      return state;
    }

    const targetDate = options?.date ?? activeView?.date ?? "";
    const reqSeq = ++seq;
    inFlightInitiator = options?.viewToken ?? null;

    const view = activeView;
    const [partnerRes, sharedRes] = await Promise.all([
      safePartnerCall<{ peer?: string }>(() =>
        api
          .from("partners")
          .select("peer")
          .eq("member", owner)
          .maybeSingle(),
      ),
      safePartnerCall<{ id: string; body: Entry }[]>(() =>
        api.rpc("shared_schedule"),
      ),
    ]);

    if (disposed || reqSeq !== seq) {
      return state;
    }
    if (options?.viewToken && activeView?.token !== options.viewToken) {
      return state;
    }

    if (inFlightInitiator === (options?.viewToken ?? null)) {
      inFlightInitiator = null;
    }

    if (partnerRes.error) {
      const errText = formatAuthorityError(partnerRes.error);
      commit({
        snapshot: {
          loaded: true,
          suspended: true,
          peerId: "",
          shared: [],
          error: errText,
        },
        appointments: [],
        appointmentsDate: targetDate,
        uiError: errText,
      });
      return state;
    }

    const nextPeer = partnerRes.data?.peer ?? "";
    if (!nextPeer) {
      commit({
        snapshot: {
          loaded: true,
          suspended: false,
          peerId: "",
          shared: [],
        },
        appointments: [],
        appointmentsDate: targetDate,
        uiError: "",
      });
      return state;
    }

    if (sharedRes.error) {
      const errText = formatAuthorityError(sharedRes.error);
      commit({
        snapshot: {
          loaded: true,
          suspended: true,
          peerId: "",
          shared: [],
          error: errText,
        },
        appointments: [],
        appointmentsDate: targetDate,
        uiError: errText,
      });
      return state;
    }

    const nextShared = sharedRes.data ?? [];

    // Apply access changes before waiting for the independent appointment list.
    const samePeer = nextPeer === state.snapshot.peerId;
    commit({
      snapshot: {
        loaded: true,
        suspended: false,
        peerId: nextPeer,
        shared: nextShared,
      },
      appointments:
        samePeer && state.appointmentsDate ? state.appointments : [],
      appointmentsDate: samePeer ? state.appointmentsDate : "",
      uiError: "",
    });
    // A later access poll must not invalidate a slow read for the same list.
    if (
      !targetDate ||
      view !== activeView ||
      (view && view.date !== targetDate) ||
      pendingList?.date === targetDate
    ) {
      return state;
    }
    const request = { date: targetDate };
    pendingList = request;
    const result = await safePartnerCall<SharedAppointmentRow[]>(() =>
      api.from("appointments").select("id,day,title").eq("day", targetDate),
    );
    if (pendingList !== request) return state;
    pendingList = null;
    commit({
      ...state,
      appointments: result.error ? [] : (result.data ?? []),
      appointmentsDate: targetDate,
      uiError: result.error ? formatAuthorityError(result.error) : "",
    });
    return state;
  }

  async function runAction<T = unknown>(
    fn: () => PromiseLike<PartnerQueryResult<T>>,
    options?: {
      date?: string;
      viewToken?: symbol;
      unlink?: boolean;
      onSuccess?: (data: T | null) => void;
    },
  ): Promise<{ ok: true; data: T | null } | { ok: false; error: unknown }> {
    if (disposed) return { ok: false, error: Error("disposed") };
    const res = await safePartnerCall<T>(fn);
    if (disposed) {
      return { ok: false, error: res.error ?? Error("disposed") };
    }
    if (res.error) {
      return { ok: false, error: res.error };
    }
    const viewStillActive =
      !options?.viewToken || activeView?.token === options.viewToken;
    if (viewStillActive) {
      options?.onSuccess?.(res.data);
    }
    if (options?.unlink) {
      confirmUnlink();
    } else {
      pendingList = null;
      seq++;
      inFlightInitiator = null;
    }
    await refresh({
      date: options?.date ?? activeView?.date,
    });
    return { ok: true, data: res.data };
  }

  function activate() {
    disposed = false;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    pendingList = null;
    seq++;
    activeView = null;
    inFlightInitiator = null;
  }

  return {
    getState: () => state,
    getSnapshot: () => state.snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    attachView,
    detachView,
    refresh,
    confirmUnlink,
    runAction,
    activate,
    dispose,
  };
}

export function reconcileSelfPreviewsWithItems(
  previews: SessionPreview[],
  items: { id: string; body: Entry }[],
): SessionPreview[] {
  const liveIds = new Set(items.map((i) => i.id));
  let changed = false;
  const next: SessionPreview[] = [];
  for (const p of previews) {
    if (p.originSource === "self" && p.originId && !liveIds.has(p.originId)) {
      changed = true;
      continue;
    }
    next.push(p);
  }
  return changed ? next : previews;
}

export function calendarDotOnDay(
  day: string,
  tab: RoleKey,
  items: { id: string; body: Entry }[],
  previews: SessionPreview[],
  partnerSnapshot?: PartnerAccessSnapshot,
): "" | "saved" | "preview" {
  const activePreviews = partnerSnapshot
    ? visiblePreviewsForPartnerSnapshot(previews, partnerSnapshot)
    : previews;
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
  const selfSaved =
    tab !== "상대" &&
    items.some((i) => !overlaidSelfIds.has(i.id) && visibleOn(i.body, day));
  if (selfSaved) return "saved";
  const hasPreview = activePreviews.some(
    (p) =>
      previewVisibleOn(p, day) &&
      (tab === "나"
        ? p.draft.target === "나"
        : tab === "상대"
          ? p.draft.target === "상대"
          : true),
  );
  return hasPreview ? "preview" : "";
}

export function draftFromAppointment(
  appt: { id: string; day: string; title: string },
  now: Date = new Date(),
): EventDraft {
  const fallback = defaultTimeRange(appt.day, now);
  return {
    id: appt.id,
    source: "appointment",
    target: "우리",
    kind: "event",
    title: appt.title,
    allDay: true,
    startDate: appt.day,
    endDate: appt.day,
    startTime: fallback.startTime,
    endTime: fallback.endTime,
    repeat: "none",
    reminder: "none",
    color: "none",
    place: "",
    description: "",
    visibility: "detail",
  };
}

export function isTitleBlank(draft: Pick<EventDraft, "kind" | "title">) {
  return draft.kind !== "journal" && !draft.title.trim();
}

export function validateDraftRange(draft: EventDraft): string {
  const timedKind = ["event", "shift", "code"].includes(draft.kind);
  if (draft.kind !== "code") {
    if (!isValidYmd(draft.startDate)) return "시작 날짜를 확인해 주세요.";
    if (["event", "shift"].includes(draft.kind) && !isValidYmd(draft.endDate))
      return "종료 날짜를 확인해 주세요.";
  }
  if (!timedKind || draft.allDay) {
    if (
      ["event", "shift"].includes(draft.kind) &&
      draft.endDate < draft.startDate
    ) {
      return "종료일은 시작일과 같거나 뒤여야 해요.";
    }
    return "";
  }
  if (!TIME_RE.test(draft.startTime) || !TIME_RE.test(draft.endTime)) {
    return "시작·종료 시간을 HH:MM 형식으로 선택해 주세요.";
  }
  if (draft.kind === "code") {
    if (draft.startTime === draft.endTime) {
      return "시작 시간과 종료 시간은 서로 달라야 해요.";
    }
    return "";
  }
  const startKey = `${draft.startDate}T${draft.startTime}`;
  const endKey = `${draft.endDate}T${draft.endTime}`;
  if (endKey <= startKey) {
    return "종료 일시는 시작 일시보다 뒤여야 해요.";
  }
  return "";
}

export function validateEventDraft(draft: EventDraft): string {
  if (isTitleBlank(draft)) {
    return draft.kind === "code"
      ? "근무 코드를 입력해 주세요."
      : "제목을 입력해 주세요.";
  }
  return validateDraftRange(draft);
}

export function isDraftDirty(a: EventDraft, b: EventDraft): boolean {
  const normAllDayA = !["event", "shift", "code"].includes(a.kind) || a.allDay;
  const normAllDayB = !["event", "shift", "code"].includes(b.kind) || b.allDay;
  if (
    a.target !== b.target ||
    a.kind !== b.kind ||
    a.title !== b.title ||
    normAllDayA !== normAllDayB ||
    a.startDate !== b.startDate ||
    (["event", "shift"].includes(a.kind) && a.endDate !== b.endDate) ||
    (!normAllDayB && (a.startTime !== b.startTime || a.endTime !== b.endTime)) ||
    a.repeat !== b.repeat ||
    a.reminder !== b.reminder ||
    a.color !== b.color ||
    a.place !== b.place ||
    a.description !== b.description ||
    a.visibility !== b.visibility ||
    (a.mood ?? "") !== (b.mood ?? "") ||
    (a.intensity ?? "") !== (b.intensity ?? "")
  ) {
    return true;
  }
  return false;
}

export function isEntryCompatibleDateSpan(draft: EventDraft): boolean {
  if (!["event", "shift"].includes(draft.kind)) return true;
  if (draft.allDay) return draft.endDate === draft.startDate;
  if (draft.endDate === draft.startDate) return draft.endTime > draft.startTime;
  if (draft.endDate === offset(draft.startDate, 1))
    return draft.endTime < draft.startTime;
  return false;
}

export function classifyDraftPersistence(
  draft: EventDraft,
  options?: { canPersistShared?: boolean },
): PersistenceClassification {
  const canPersistShared = Boolean(options?.canPersistShared);

  if (draft.source === "partner" || draft.target === "상대") {
    return {
      mode: "session-preview",
      nonPersistent: true,
      unsupportedFields: ["상대 일정 편집"],
      notice: "상대 일정은 현재 세션에서만 미리보기로 보이며 저장되지 않아요.",
    };
  }

  if (draft.target === "우리") {
    const unsupported: string[] = [];
    if (!draft.allDay) unsupported.push("시간 지정");
    if (draft.endDate !== draft.startDate) unsupported.push("여러 날 기간");
    if (draft.repeat !== "none") unsupported.push("반복");
    if (draft.reminder !== "none") unsupported.push("알림");
    if (draft.color !== "none") unsupported.push("색상");
    if (draft.place.trim()) unsupported.push("장소");
    if (draft.description.trim()) unsupported.push("설명");

    if (canPersistShared && unsupported.length === 0) {
      return {
        mode: "shared-appointment",
        nonPersistent: false,
        unsupportedFields: [],
        notice: "",
      };
    }
    const notice = !canPersistShared
      ? "상대와 온라인 연결 전에는 현재 세션에서만 보이며 저장되지 않아요."
      : `${unsupported.join("·")} 항목은 아직 저장 전이라 현재 세션에서만 유지돼요.`;
    return {
      mode: "session-preview",
      nonPersistent: true,
      unsupportedFields: !canPersistShared
        ? ["온라인 연결 필요", ...unsupported]
        : unsupported,
      notice,
    };
  }

  if (!["event", "shift"].includes(draft.kind)) {
    return {
      mode: "self-entry",
      nonPersistent: false,
      unsupportedFields: [],
      notice: "",
    };
  }

  const unsupported: string[] = [];
  if (!isEntryCompatibleDateSpan(draft)) unsupported.push("여러 날 기간");
  if (draft.reminder !== "none" && draft.reminder !== "start") {
    unsupported.push(`알림(${reminderLabel(draft.reminder)})`);
  }
  if (draft.color !== "none") unsupported.push("색상");
  if (draft.place.trim()) unsupported.push("장소");
  if (draft.description.trim()) unsupported.push("설명");

  if (unsupported.length === 0) {
    return {
      mode: "self-entry",
      nonPersistent: false,
      unsupportedFields: [],
      notice: "",
    };
  }

  return {
    mode: "session-preview",
    nonPersistent: true,
    unsupportedFields: unsupported,
    notice: `${unsupported.join("·")} 항목은 아직 저장 전이라 현재 세션에서만 유지돼요.`,
  };
}

export function draftToEntry(draft: EventDraft): Entry {
  if (draft.source === "partner") {
    throw Error("상대 일정은 내 일정으로 저장할 수 없어요.");
  }
  const timedKind = ["event", "shift", "code"].includes(draft.kind);
  const useTimes = timedKind && !draft.allDay;
  const entry: Entry = {
    kind: draft.kind,
    date: draft.startDate,
    title: draft.kind === "journal" ? "하루 기록" : draft.title.trim(),
    start: useTimes ? draft.startTime : "",
    end: useTimes ? draft.endTime : "",
    repeat: ["event", "shift"].includes(draft.kind) ? draft.repeat : "none",
    visibility: ["event", "shift"].includes(draft.kind)
      ? draft.visibility
      : "private",
  };
  if (draft.done !== undefined) entry.done = draft.done;
  if (draft.kind === "journal") {
    if (draft.mood) entry.mood = draft.mood;
    if (draft.intensity) entry.intensity = draft.intensity;
  }
  if (["event", "shift"].includes(draft.kind)) {
    entry.remind = draft.reminder === "start";
  }
  if (draft.imported !== undefined) entry.imported = draft.imported;
  return entry;
}

export function previewVisibleOn(preview: SessionPreview, day: string): boolean {
  const d = preview.draft;
  if (d.kind === "code" || day < d.startDate) return false;
  const spanDays = Math.max(
    0,
    Math.round(
      (Date.parse(d.endDate + "T00:00:00Z") -
        Date.parse(d.startDate + "T00:00:00Z")) /
        86400000,
    ),
  );
  if (d.repeat === "none") {
    return day >= d.startDate && day <= d.endDate;
  }
  const maxOffset = Math.min(spanDays, 366);
  for (let k = 0; k <= maxOffset; k++) {
    const candidateStart = offset(day, -k);
    if (
      candidateStart >= d.startDate &&
      occurs({ date: d.startDate, repeat: d.repeat }, candidateStart)
    ) {
      return true;
    }
  }
  return false;
}

export function formatDraftScheduleSummary(draft: EventDraft): string {
  const sameDay = draft.startDate === draft.endDate;
  if (draft.allDay || !["event", "shift", "code"].includes(draft.kind)) {
    return sameDay
      ? `${draft.startDate} · 종일`
      : `${draft.startDate} – ${draft.endDate} · 종일`;
  }
  if (sameDay) {
    return `${draft.startTime} – ${draft.endTime}`;
  }
  if (
    draft.endDate === offset(draft.startDate, 1) &&
    draft.endTime < draft.startTime
  ) {
    return `${draft.startTime} – 다음 날 ${draft.endTime}`;
  }
  return `${draft.startDate} ${draft.startTime} – ${draft.endDate} ${draft.endTime}`;
}
