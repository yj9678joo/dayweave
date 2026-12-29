import { visibleOn, type Entry } from "../../shared/domain";
import type { RoleKey } from "../../shared/ui";
import {
  isPartnerDetailEditable,
  isPartnerOriginDraft,
  isPartnerOriginPreview,
  lockPartnerOriginDraft,
  previewVisibleOn,
  type EventDraft,
  type SessionPreview,
} from "../records/eventDraft";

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
