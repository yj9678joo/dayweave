const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");

const mobileNodeModules = path.join(__dirname, "..", "node_modules");
const React = require(path.join(mobileNodeModules, "react"));
const { renderToStaticMarkup } = require(
  path.join(mobileNodeModules, "react-dom", "server"),
);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dayweave-editor-test-"));
const handles = [];
process.on("exit", () => {
  for (const db of handles) db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function compileTs(m, p) {
  const isTsx = p.endsWith(".tsx");
  const { outputText } = ts.transpileModule(fs.readFileSync(p, "utf8"), {
    fileName: p,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: isTsx ? ts.JsxEmit.ReactJSX : ts.JsxEmit.Preserve,
      esModuleInterop: true,
    },
  });
  m._compile(outputText, p);
}

require.extensions[".ts"] = compileTs;
require.extensions[".tsx"] = compileTs;

function flattenStyle(s) {
  if (!s) return {};
  if (typeof s === "function") return flattenStyle(s({ pressed: false }));
  if (Array.isArray(s))
    return s.reduce((acc, item) => Object.assign(acc, flattenStyle(item)), {});
  return typeof s === "object" ? s : {};
}

function makeHost(tag) {
  return function HostComponent(props) {
    const {
      children,
      accessibilityLabel,
      accessibilityRole,
      accessibilityState,
      placeholder,
      value,
      disabled,
      style,
    } = props || {};
    const flat = flattenStyle(style);
    const attrs = {
      "data-rn": tag,
      "aria-label": accessibilityLabel,
      role: accessibilityRole,
      "data-selected":
        accessibilityState?.selected !== undefined
          ? String(accessibilityState.selected)
          : undefined,
      "data-disabled":
        disabled !== undefined
          ? String(Boolean(disabled))
          : accessibilityState?.disabled !== undefined
            ? String(Boolean(accessibilityState.disabled))
            : undefined,
      "data-bg": flat.backgroundColor,
      "data-min-height": flat.minHeight,
      placeholder,
      defaultValue: value !== undefined ? String(value) : undefined,
    };
    if (tag === "TextInput") return React.createElement("textarea", attrs);
    if (tag === "Switch")
      return React.createElement("input", {
        ...attrs,
        type: "checkbox",
        defaultChecked: Boolean(value),
      });
    return React.createElement("div", attrs, children);
  };
}

let lastAlert = null;
let mockViewport = { width: 1024, height: 900 };
class MockAnimatedValue {
  constructor(v) {
    this._v = v;
  }
  setValue(v) {
    this._v = v;
  }
  interpolate() {
    return 0;
  }
}
const AnimatedViewHost = makeHost("AnimatedView");
const rnMock = {
  View: makeHost("View"),
  Text: makeHost("Text"),
  TextInput: makeHost("TextInput"),
  Pressable: makeHost("Pressable"),
  ScrollView: makeHost("ScrollView"),
  Switch: makeHost("Switch"),
  Image: makeHost("Image"),
  KeyboardAvoidingView: makeHost("KeyboardAvoidingView"),
  Modal: makeHost("Modal"),
  Animated: {
    Value: MockAnimatedValue,
    View: AnimatedViewHost,
    timing: () => ({ start: (cb) => cb?.({ finished: true }) }),
    spring: () => ({ start: (cb) => cb?.({ finished: true }) }),
  },
  Easing: {
    cubic: (t) => t,
    out: (fn) => fn,
    in: (fn) => fn,
  },
  PanResponder: {
    create: () => ({ panHandlers: {} }),
  },
  AppState: {
    currentState: "active",
    addEventListener: () => ({ remove: () => {} }),
  },
  useWindowDimensions: () => mockViewport,
  Alert: {
    alert: (title, body, buttons) => {
      lastAlert = { title, body, buttons };
    },
  },
  Platform: { OS: "web", select: (o) => o.web ?? o.default },
  StyleSheet: {
    hairlineWidth: 1,
    absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
    create: (styles) => styles,
    flatten: flattenStyle,
  },
};

let mockBackend = null;
const normalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  if (name === "react" || name.startsWith("react/")) {
    return normalLoad.call(this, path.join(mobileNodeModules, name), parent, isMain);
  }
  if (name === "react-native") return rnMock;
  if (name === "react-native-safe-area-context") {
    return {
      SafeAreaProvider: makeHost("SafeAreaProvider"),
      SafeAreaView: makeHost("SafeAreaView"),
      useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    };
  }
  if (name === "@react-native-community/netinfo") {
    return {
      addEventListener: (cb) => {
        cb({ isConnected: true, isInternetReachable: true });
        return () => {};
      },
    };
  }
  if (name === "expo-apple-authentication") {
    return {
      AppleAuthenticationButton: makeHost("AppleAuthenticationButton"),
      AppleAuthenticationButtonType: { SIGN_IN: 0 },
      AppleAuthenticationButtonStyle: { BLACK: 0 },
    };
  }
  if (name === "expo-notifications") {
    return {
      requestPermissionsAsync: async () => ({ granted: true }),
      getPermissionsAsync: async () => ({ granted: false }),
      getAllScheduledNotificationsAsync: async () => [],
      cancelScheduledNotificationAsync: async () => {},
      scheduleNotificationAsync: async () => {},
      SchedulableTriggerInputTypes: { DATE: "date" },
    };
  }
  if (name === "expo-secure-store") {
    return {
      getItemAsync: async () => null,
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    };
  }
  if (name === "expo-document-picker") {
    return { getDocumentAsync: async () => ({ canceled: true }) };
  }
  if (name === "expo-file-system") {
    return { File: class {} };
  }
  if (name === "expo-image-picker") {
    return { launchImageLibraryAsync: async () => ({ canceled: true }) };
  }
  if (name === "expo-image-manipulator") {
    return { ImageManipulator: {}, SaveFormat: { JPEG: "jpeg" } };
  }
  if (name === "expo-router") {
    return {
      useLocalSearchParams: () => ({ day: "2026-12-17", target: "나" }),
    };
  }
  if (name === "../shared/backend" || name === "../../shared/backend") {
    return {
      get backend() {
        return mockBackend;
      },
    };
  }
  if (name === "../features/auth/appleSignIn" || name === "../../features/auth/appleSignIn") {
    return {
      appleCredential: async () => ({ credential: {} }),
      signIn: async () => {},
    };
  }
  if (name === "expo-crypto") return { randomUUID };
  if (name === "expo-sqlite") {
    return {
      openDatabaseSync(nameArg) {
        const db = new DatabaseSync(path.join(dir, nameArg));
        handles.push(db);
        return {
          execSync: (q) => db.exec(q),
          runSync: (q, ...a) => db.prepare(q).run(...a),
          getAllSync: (q, ...a) => db.prepare(q).all(...a),
          getFirstSync: (q, ...a) => db.prepare(q).get(...a),
          withTransactionSync(fn) {
            db.exec("begin");
            try {
              fn();
              db.exec("commit");
            } catch (e) {
              db.exec("rollback");
              throw e;
            }
          },
        };
      },
    };
  }
  return normalLoad.call(this, name, parent, isMain);
};

const { CalendarStore } = require("../src/features/sync/store.ts");
const { fresh } = require("../src/shared/domain.ts");
const { c, role, WebAppFrame } = require("../src/shared/ui.tsx");
const {
  HOURS,
  KIND_OPTIONS,
  MINUTES,
  PASTEL_COLORS,
  REMINDER_OPTIONS,
  REPEAT_OPTIONS,
  TIME_PICKER_ITEM_HEIGHT,
  TIME_PICKER_VERTICAL_PADDING,
  TIME_PICKER_VIEWPORT_HEIGHT,
  classifyDraftPersistence,
  createEventDraft,
  defaultTimeRange,
  draftFromAppointment,
  draftFromEntry,
  draftFromPartnerItem,
  draftToEntry,
  formatKoreanDate,
  isDraftDirty,
  isPartnerDetailEditable,
  isTitleBlank,
  normalizeDraftTargetChange,
  previewVisibleOn,
  reconcileSelfPreviewsWithItems,
  timePickerCenterOffset,
  validateDraftRange,
  validateEventDraft,
} = require("../src/features/records/eventDraft.ts");
const {
  calendarDotOnDay,
  createMonthAppointmentLoader,
  createPartnerAuthority,
  hasPartnerDetailAccess,
  reconcileEditorWithPartnerSnapshot,
  reconcilePartnerOriginPreviews,
  shouldRevokeOpenEditor,
  visiblePreviewsForPartnerSnapshot,
} = require("../src/features/sharing/partnerAccess.ts");
const { Editor, AddRecordSheet } = require("../src/screens/record-editor/Editor.tsx");
const { Pair } = require("../src/screens/sharing/Pair.tsx");
const { PreviewCard } = require("../src/screens/sharing/PreviewCard.tsx");
const { CalendarScreen: Calendar } = require("../src/screens/calendar/CalendarScreen.tsx");
const { FAB_MENU_ITEMS, FabQuickActions } = require("../src/screens/calendar/FabQuickActions.tsx");
const EditorPreviewScreen = require("../src/app/editor-preview.tsx").default;

function mountInteractive(Component, getProps) {
  const states = [];
  let cursor = 0;
  const memos = [];
  let memoCursor = 0;
  const refs = [];
  let refCursor = 0;
  let pendingEffects = [];

  const origUseState = React.useState;
  const origUseMemo = React.useMemo;
  const origUseRef = React.useRef;
  const origUseCallback = React.useCallback;
  const origUseEffect = React.useEffect;

  function renderTree() {
    cursor = 0;
    memoCursor = 0;
    refCursor = 0;
    pendingEffects = [];
    React.useState = (init) => {
      const idx = cursor++;
      if (!(idx in states)) {
        states[idx] = typeof init === "function" ? init() : init;
      }
      const setter = (next) => {
        states[idx] = typeof next === "function" ? next(states[idx]) : next;
      };
      return [states[idx], setter];
    };
    React.useMemo = (fn) => {
      const idx = memoCursor++;
      memos[idx] = fn();
      return memos[idx];
    };
    React.useRef = (init) => {
      const idx = refCursor++;
      if (!(idx in refs)) {
        refs[idx] = { current: init };
      }
      return refs[idx];
    };
    React.useCallback = (fn) => fn;
    React.useEffect = (fn) => {
      pendingEffects.push(fn);
    };
    try {
      return expand(Component(getProps()));
    } finally {
      React.useState = origUseState;
      React.useMemo = origUseMemo;
      React.useRef = origUseRef;
      React.useCallback = origUseCallback;
      React.useEffect = origUseEffect;
    }
  }

  function flushEffects() {
    const cleanups = [];
    for (const fn of pendingEffects) {
      const cleanup = fn();
      if (typeof cleanup === "function") cleanups.push(cleanup);
    }
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }

  function expand(node) {
    if (node == null || typeof node === "boolean") return null;
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(expand).filter((v) => v !== null);
    if (typeof node.type === "function") {
      if (node.type.name === "HostComponent") {
        const kids = expand(node.props?.children);
        return {
          host: true,
          props: node.props || {},
          children: Array.isArray(kids) ? kids : kids ? [kids] : [],
        };
      }
      return expand(node.type(node.props || {}));
    }
    const kids = expand(node.props?.children);
    return {
      host: false,
      props: node.props || {},
      children: Array.isArray(kids) ? kids : kids ? [kids] : [],
    };
  }

  function findAll(tree, pred, out = []) {
    if (!tree || typeof tree === "string") return out;
    if (Array.isArray(tree)) {
      for (const item of tree) findAll(item, pred, out);
      return out;
    }
    if (pred(tree)) out.push(tree);
    for (const child of tree.children || []) findAll(child, pred, out);
    return out;
  }

  function textOf(tree) {
    if (!tree) return "";
    if (typeof tree === "string") return tree;
    if (Array.isArray(tree)) return tree.map(textOf).join("");
    return (tree.children || []).map(textOf).join("");
  }

  return { renderTree, flushEffects, findAll, textOf };
}

test("default selected day next hour 1h and overnight boundary hydration", () => {
  const afternoon = new Date(2026, 11, 16, 16, 6, 50);
  const draft = createEventDraft("2026-12-23", "나", afternoon);
  assert.equal(draft.allDay, false);
  assert.equal(draft.startDate, "2026-12-23");
  assert.equal(draft.endDate, "2026-12-23");
  assert.equal(draft.startTime, "17:00");
  assert.equal(draft.endTime, "18:00");
  assert.equal(formatKoreanDate("2026-12-23"), "2026. 12. 23. (수)");

  const late = defaultTimeRange(
    "2028-02-29",
    new Date(2028, 1, 29, 22, 45, 0),
  );
  assert.equal(late.startDate, "2028-02-29");
  assert.equal(late.endDate, "2028-03-01");
  assert.equal(late.startTime, "23:00");
  assert.equal(late.endTime, "00:00");

  const overnightEntry = {
    ...fresh("2028-02-29", "shift"),
    title: "N",
    start: "22:00",
    end: "07:00",
    visibility: "busy",
  };
  const hydrated = draftFromEntry(overnightEntry, { id: "shift-1" });
  assert.equal(hydrated.startDate, "2028-02-29");
  assert.equal(hydrated.endDate, "2028-03-01");
  assert.equal(hydrated.visibility, "busy");
  assert.equal(
    classifyDraftPersistence(hydrated).mode,
    "self-entry",
  );
});

test("privacy preserved for busy partner items while detailed partner events lock to 상대 session preview", () => {
  const busyPartner = {
    id: "p-busy",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "바쁨",
      start: "14:00",
      end: "18:00",
    },
  };
  assert.equal(isPartnerDetailEditable(busyPartner.body), false);
  assert.equal(draftFromPartnerItem(busyPartner), null);

  const explicitBusy = {
    id: "p-busy-2",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "개인 병원",
      visibility: "busy",
    },
  };
  assert.equal(isPartnerDetailEditable(explicitBusy.body), false);
  assert.equal(draftFromPartnerItem(explicitBusy), null);

  const detailedPartner = {
    id: "p-detail",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "저녁 약속",
      start: "19:00",
      end: "21:00",
    },
  };
  assert.equal(isPartnerDetailEditable(detailedPartner.body), true);
  const partnerDraft = draftFromPartnerItem(
    detailedPartner,
    new Date(2026, 11, 16, 12, 0, 0),
    "peer-a",
  );
  assert.ok(partnerDraft);
  assert.equal(partnerDraft.target, "상대");
  assert.equal(partnerDraft.source, "partner");
  assert.equal(partnerDraft.partnerPeerId, "peer-a");

  // Partner edits are locked to 상대, remain session-only preview, and refuse self entry conversion.
  const partnerPersist = classifyDraftPersistence(partnerDraft);
  assert.equal(partnerPersist.mode, "session-preview");
  assert.equal(partnerPersist.nonPersistent, true);

  const attemptedSelf = normalizeDraftTargetChange({
    ...partnerDraft,
    target: "나",
    kind: "todo",
  });
  assert.equal(attemptedSelf.target, "상대");
  assert.equal(attemptedSelf.kind, "event");
  assert.equal(attemptedSelf.source, "partner");
  assert.throws(() => draftToEntry(partnerDraft), /상대 일정/);

  const switchedToSelf = classifyDraftPersistence({
    ...partnerDraft,
    target: "나",
  });
  assert.equal(switchedToSelf.mode, "session-preview");
  assert.equal(switchedToSelf.nonPersistent, true);
});

test("unsupported values never silently drop or write to self store, while supported kinds and visibility persist", () => {
  const store = new CalendarStore(randomUUID());
  const base = {
    ...createEventDraft(
      "2026-12-16",
      "나",
      new Date(2026, 11, 16, 10, 15, 0),
    ),
    title: "팀 미팅",
    visibility: "detail",
    repeat: "weekly",
    reminder: "start",
  };

  assert.equal(classifyDraftPersistence(base).mode, "self-entry");
  const entry = draftToEntry(base);
  assert.equal(entry.visibility, "detail");
  assert.equal(entry.remind, true);
  assert.equal(entry.repeat, "weekly");
  store.save([{ id: "self-1", body: entry }]);
  assert.equal(store.items().length, 1);
  assert.equal(store.items()[0].body.visibility, "detail");

  for (const patch of [
    { color: "lavender" },
    { place: "성수역 2번 출구" },
    { description: "준비물 챙기기" },
    { reminder: "30m" },
    { allDay: true, endDate: "2026-12-18" },
  ]) {
    const res = classifyDraftPersistence({ ...base, ...patch });
    assert.equal(res.mode, "session-preview");
    assert.equal(res.nonPersistent, true);
    assert.ok(res.notice.includes("현재 세션"));
  }

  // Shared '우리' persists only when online+paired with supported appointment fields; otherwise session preview.
  const apptDraft = draftFromAppointment({
    id: "appt-1",
    day: "2026-12-24",
    title: "크리스마스 이브",
  });
  assert.equal(
    classifyDraftPersistence(apptDraft, { canPersistShared: true }).mode,
    "shared-appointment",
  );
  assert.equal(
    classifyDraftPersistence(apptDraft, { canPersistShared: false }).mode,
    "session-preview",
  );
  assert.equal(
    classifyDraftPersistence(
      { ...apptDraft, place: "한강공원" },
      { canPersistShared: true },
    ).mode,
    "session-preview",
  );

  // Other kinds (todo, countdown, journal, code) still convert and persist cleanly.
  const journalDraft = {
    ...draftFromEntry(fresh("2026-12-16", "journal")),
    mood: "😊 좋음",
    intensity: "🟢 가벼움",
  };
  assert.equal(isTitleBlank(journalDraft), false);
  assert.equal(validateEventDraft(journalDraft), "");
  const journalEntry = draftToEntry(journalDraft);
  store.save([{ id: "journal-1", body: journalEntry }]);
  assert.equal(store.items().find((i) => i.id === "journal-1").body.mood, "😊 좋음");

  // Multi-day preview visibility spans across days.
  const preview = {
    previewId: "pv-1",
    originSource: "new",
    draft: { ...base, allDay: true, startDate: "2026-12-16", endDate: "2026-12-18", repeat: "none" },
    reason: "여러 날",
    updatedAt: 1,
  };
  assert.equal(previewVisibleOn(preview, "2026-12-15"), false);
  assert.equal(previewVisibleOn(preview, "2026-12-16"), true);
  assert.equal(previewVisibleOn(preview, "2026-12-17"), true);
  assert.equal(previewVisibleOn(preview, "2026-12-18"), true);
  assert.equal(previewVisibleOn(preview, "2026-12-19"), false);
});

test("standalone web preview rendering and full interactive UI flow", async () => {
  const fixedNow = new Date(2026, 11, 16, 16, 6, 50);

  // 1. Independent SSR/Web preview render without any external provider or props
  const html = renderToStaticMarkup(React.createElement(Editor, { now: fixedNow }));
  assert.ok(html.includes("일정 만들기"));
  assert.ok(html.includes("시작"));
  assert.ok(html.includes("종료"));
  assert.ok(html.includes("17:00"));
  assert.ok(html.includes("18:00"));
  assert.ok(html.includes(role.나.color));
  assert.ok(html.includes("반복 없음"));
  assert.ok(html.includes("알림 없음"));
  assert.ok(html.includes("색상 없음"));

  assert.equal(html.includes('aria-label="기록 유형 변경"'), false);
  assert.ok(html.includes('aria-label="일정 제목"'));
  const idxRepeat = html.indexOf(">반복<");
  const idxPlace = html.indexOf('placeholder="장소"');
  const idxDesc = html.indexOf('placeholder="설명"');
  const idxReminder = html.indexOf(">알림<");
  const idxColor = html.indexOf(">색상<");
  assert.ok(idxRepeat < idxPlace);
  assert.ok(idxPlace < idxDesc);
  assert.ok(idxDesc < idxReminder);
  assert.ok(idxReminder < idxColor);

  // PreviewCard states non-persistence concisely once without repeated paragraph
  const cardHtml = renderToStaticMarkup(
    React.createElement(PreviewCard, {
      preview: {
        previewId: "pv-card",
        originSource: "partner",
        draft: {
          ...createEventDraft("2026-12-16", "상대", fixedNow),
          title: "상대 저녁 일정",
          place: "합정",
        },
        reason: "상대 미리보기",
        updatedAt: 1,
      },
      onEdit: () => {},
      onRemove: () => {},
    }),
  );
  assert.ok(cardHtml.includes("미저장 미리보기"));
  assert.equal((cardHtml.match(/세션/g) || []).length, 0);
  assert.ok(cardHtml.includes("합정"));

  // 2. Interactive UI checks: blank CTA disabled, all-day hides times while preserving 시작/종료 labels, sheets, circular swatch palette, concise notice, range error, dirty confirm, preview submit
  let closedCount = 0;
  const submitted = [];
  const harness = mountInteractive(Editor, () => ({
    now: fixedNow,
    close: () => {
      closedCount++;
    },
    onSubmitDraft: (res) => {
      submitted.push(res);
    },
  }));

  let tree = harness.renderTree();

  const chosen = [];
  const sheet = mountInteractive(AddRecordSheet, () => ({
    onSelect: (kind) => chosen.push(kind),
    onClose: () => {},
  }));
  const menu = sheet.renderTree();
  for (const opt of KIND_OPTIONS) {
    sheet.findAll(menu, (n) => n.props?.onPress && sheet.textOf(n) === opt.label)[0].props.onPress();
  }
  assert.deepEqual(chosen, ["event", "shift", "todo", "countdown", "journal", "code"]);

  // Clean close exits immediately without discard prompt
  const closeBtn = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "닫기",
  )[0];
  closeBtn.props.onPress();
  assert.equal(closedCount, 1);

  // Blank title disables bottom CTA
  const initialCta = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "일정 만들기",
  )[0];
  assert.equal(initialCta.props.disabled, true);

  // Verify 3 role pills exist and selecting '상대' highlights with role.상대.color and shows ONE concise notice
  const partnerPill = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "상대 일정",
  )[0];
  partnerPill.props.onPress();
  tree = harness.renderTree();
  const updatedPartnerPill = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "상대 일정",
  )[0];
  assert.equal(updatedPartnerPill.props.accessibilityState.selected, true);
  const noticeSummaries = harness.findAll(
    tree,
    (n) => n.props?.accessibilityRole === "summary",
  );
  assert.equal(noticeSummaries.length, 1);
  assert.equal((harness.textOf(tree).match(/세션/g) || []).length, 1);

  // Toggle all-day switch ON -> hides start/end times while keeping visible 시작/종료 labels
  assert.equal(
    harness.findAll(tree, (n) => n.props?.accessibilityLabel === "시작 시간 선택")
      .length,
    1,
  );
  const allDaySwitch = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "종일",
  )[0];
  allDaySwitch.props.onValueChange(true);
  tree = harness.renderTree();
  assert.equal(
    harness.findAll(tree, (n) => n.props?.accessibilityLabel === "시작 시간 선택")
      .length,
    0,
  );
  assert.equal(
    harness.findAll(tree, (n) => n.props?.accessibilityLabel === "종료 시간 선택")
      .length,
    0,
  );
  assert.ok(harness.textOf(tree).includes("시작"));
  assert.ok(harness.textOf(tree).includes("종료"));

  // Toggle all-day back OFF -> restores times
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "종일")[0]
    .props.onValueChange(false);
  tree = harness.renderTree();
  assert.equal(
    harness.findAll(tree, (n) => n.props?.accessibilityLabel === "시작 시간 선택")
      .length,
    1,
  );

  // Open repeat and reminder bottom sheets (without repeated session labels)
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "반복 설정")[0]
    .props.onPress();
  tree = harness.renderTree();
  for (const opt of REPEAT_OPTIONS) {
    assert.ok(harness.textOf(tree).includes(opt.label));
  }
  harness
    .findAll(tree, (n) => harness.textOf(n) === "매주" && n.props?.onPress)[0]
    .props.onPress();
  tree = harness.renderTree();

  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "알림 설정")[0]
    .props.onPress();
  tree = harness.renderTree();
  for (const opt of REMINDER_OPTIONS) {
    assert.ok(harness.textOf(tree).includes(opt.label));
  }
  assert.equal((harness.textOf(tree).match(/세션 미리보기/g) || []).length, 0);
  harness
    .findAll(tree, (n) => harness.textOf(n) === "10분 전" && n.props?.onPress)[0]
    .props.onPress();
  tree = harness.renderTree();

  // Compact circular pastel swatch palette with selected indication
  const swatches = harness.findAll(
    tree,
    (n) =>
      n.props?.accessibilityRole === "button" &&
      String(n.props?.accessibilityLabel || "").startsWith("색상 "),
  );
  assert.equal(swatches.length, PASTEL_COLORS.length);
  const lavenderSwatch = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "색상 라벤더",
  )[0];
  assert.equal(lavenderSwatch.props.accessibilityState.selected, false);
  lavenderSwatch.props.onPress();
  tree = harness.renderTree();
  const activeLavender = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "색상 라벤더",
  )[0];
  assert.equal(activeLavender.props.accessibilityState.selected, true);
  assert.equal(flattenStyle(activeLavender.props.style).borderColor, c.ink);
  assert.ok(harness.textOf(tree).includes("라벤더"));

  // Fill title, inline place, and multi-line auto-growing description
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "일정 제목")[0]
    .props.onChangeText("주간 체크인");
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "장소")[0]
    .props.onChangeText("연남동 카페");
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "설명")[0]
    .props.onChangeText("첫째 줄\n둘째 줄\n셋째 줄\n넷째 줄");
  tree = harness.renderTree();
  const descInput = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "설명",
  )[0];
  assert.ok(flattenStyle(descInput.props.style).minHeight >= 100);

  // Set invalid end time (16:00 < 17:00) via time picker and verify range validation blocks submit
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "종료 시간 선택")[0]
    .props.onPress();
  tree = harness.renderTree();
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "16시")[0]
    .props.onPress();
  tree = harness.renderTree();
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "시간 선택 완료")[0]
    .props.onPress();
  tree = harness.renderTree();
  assert.ok(harness.textOf(tree).includes("종료 일시는 시작 일시보다 뒤여야 해요."));

  const ctaWhileInvalid = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "미리보기로 반영",
  )[0];
  assert.equal(ctaWhileInvalid.props.disabled, false);
  await ctaWhileInvalid.props.onPress();
  assert.equal(submitted.length, 0);

  // Fix end time to 19:37 (non-5m minute!) and verify dirty close opens discard confirmation sheet
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "종료 시간 선택")[0]
    .props.onPress();
  tree = harness.renderTree();
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "19시")[0]
    .props.onPress();
  tree = harness.renderTree();
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "37분")[0]
    .props.onPress();
  tree = harness.renderTree();
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "시간 선택 완료")[0]
    .props.onPress();
  tree = harness.renderTree();
  assert.equal(
    validateDraftRange({
      ...createEventDraft("2026-12-16", "상대", fixedNow),
      startTime: "17:00",
      endTime: "19:37",
    }),
    "",
  );

  // Dirty close prompts discard confirmation instead of closing immediately
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "닫기")[0]
    .props.onPress();
  tree = harness.renderTree();
  assert.equal(closedCount, 1);
  assert.ok(harness.textOf(tree).includes("작성 중인 내용을 닫을까요?"));

  // Choosing '계속 작성' dismisses confirm sheet and keeps draft
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "계속 작성")[0]
    .props.onPress();
  tree = harness.renderTree();
  assert.equal(closedCount, 1);
  assert.equal(isDraftDirty(createEventDraft("2026-12-16", "나", fixedNow), {
    ...createEventDraft("2026-12-16", "상대", fixedNow),
    title: "주간 체크인",
  }), true);

  // Submit valid partner/rich draft -> emits session-preview with all fields preserved including :37 minute
  const validCta = harness.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "미리보기로 반영",
  )[0];
  await validCta.props.onPress();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].mode, "session-preview");
  assert.equal(submitted[0].draft.target, "상대");
  assert.equal(submitted[0].draft.title, "주간 체크인");
  assert.equal(submitted[0].draft.endTime, "19:37");
  assert.equal(submitted[0].draft.repeat, "weekly");
  assert.equal(submitted[0].draft.reminder, "10m");
  assert.equal(submitted[0].draft.color, "lavender");
  assert.equal(submitted[0].draft.place, "연남동 카페");
  assert.ok(submitted[0].draft.description.includes("넷째 줄"));

  // Confirm discard actually closes when '변경사항 폐기' is pressed
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "닫기")[0]
    .props.onPress();
  tree = harness.renderTree();
  harness
    .findAll(tree, (n) => n.props?.accessibilityLabel === "변경사항 폐기")[0]
    .props.onPress();
  assert.equal(closedCount, 2);
});

test("time picker exposes all 00-59 minutes in create and edit and centers selected hour/minute including 00:00 and 23:59 edges", () => {
  assert.equal(HOURS.length, 24);
  assert.equal(MINUTES.length, 60);
  assert.equal(MINUTES[0], "00");
  assert.equal(MINUTES[59], "59");

  for (const { label, startTime, endTime, isEditing } of [
    { label: "top edge create", startTime: "00:00", endTime: "01:07", isEditing: false },
    { label: "middle edit", startTime: "14:37", endTime: "15:43", isEditing: true },
    { label: "bottom edge edit", startTime: "22:58", endTime: "23:59", isEditing: true },
  ]) {
    const fixedNow = new Date(2026, 11, 16, 9, 0, 0);
    const draft = {
      ...createEventDraft("2026-12-16", "나", fixedNow),
      id: isEditing ? "self-edge" : undefined,
      source: isEditing ? "self" : "new",
      title: label,
      startTime,
      endTime,
    };
    const harness = mountInteractive(Editor, () => ({
      initialDraft: draft,
      isEditing,
      now: fixedNow,
    }));

    let tree = harness.renderTree();
    const targetButton =
      startTime === "00:00" || startTime === "14:37"
        ? "시작 시간 선택"
        : "종료 시간 선택";
    const activeTime =
      targetButton === "시작 시간 선택" ? startTime : endTime;
    const expectedHourIdx = Number(activeTime.slice(0, 2));
    const expectedMinIdx = Number(activeTime.slice(3, 5));

    harness
      .findAll(tree, (n) => n.props?.accessibilityLabel === targetButton)[0]
      .props.onPress();
    tree = harness.renderTree();

    const hourList = harness.findAll(
      tree,
      (n) => n.props?.accessibilityLabel === "시 목록",
    )[0];
    const minList = harness.findAll(
      tree,
      (n) => n.props?.accessibilityLabel === "분 목록",
    )[0];
    assert.ok(hourList && minList, label);

    // Every single 00-23 hour and 00-59 minute option is rendered and accessible
    const hourOptions = harness.findAll(hourList, (n) =>
      /^\d+시$/.test(String(n.props?.accessibilityLabel || "")),
    );
    const minOptions = harness.findAll(minList, (n) =>
      /^\d+분$/.test(String(n.props?.accessibilityLabel || "")),
    );
    assert.equal(hourOptions.length, 24, label);
    assert.equal(minOptions.length, 60, label);

    // Verify visual center of selected hour & minute inside viewport equals exact viewport midpoint (110px) even at 00 and 23/59 edges
    const hourOffset = hourList.props.contentOffset.y;
    const minOffset = minList.props.contentOffset.y;
    const hourPad = flattenStyle(hourList.props.contentContainerStyle).paddingVertical;
    const minPad = flattenStyle(minList.props.contentContainerStyle).paddingVertical;
    assert.equal(hourPad, TIME_PICKER_VERTICAL_PADDING);
    assert.equal(minPad, TIME_PICKER_VERTICAL_PADDING);

    const hourCenterInViewport =
      hourPad +
      expectedHourIdx * TIME_PICKER_ITEM_HEIGHT +
      TIME_PICKER_ITEM_HEIGHT / 2 -
      hourOffset;
    const minCenterInViewport =
      minPad +
      expectedMinIdx * TIME_PICKER_ITEM_HEIGHT +
      TIME_PICKER_ITEM_HEIGHT / 2 -
      minOffset;
    assert.equal(hourCenterInViewport, TIME_PICKER_VIEWPORT_HEIGHT / 2, label);
    assert.equal(minCenterInViewport, TIME_PICKER_VIEWPORT_HEIGHT / 2, label);

    // Also verify imperative scrollTo fires with exact offset on layout
    let scrolledHourY = -1;
    let scrolledMinY = -1;
    hourList.props.ref.current = {
      scrollTo: ({ y }) => {
        scrolledHourY = y;
      },
    };
    minList.props.ref.current = {
      scrollTo: ({ y }) => {
        scrolledMinY = y;
      },
    };
    hourList.props.onLayout({
      nativeEvent: { layout: { height: TIME_PICKER_VIEWPORT_HEIGHT } },
    });
    minList.props.onLayout({
      nativeEvent: { layout: { height: TIME_PICKER_VIEWPORT_HEIGHT } },
    });
    assert.equal(
      scrolledHourY,
      timePickerCenterOffset(expectedHourIdx, 24),
      label,
    );
    assert.equal(
      scrolledMinY,
      timePickerCenterOffset(expectedMinIdx, 60),
      label,
    );
  }
});

test("partner-origin privacy P1 revokes previews and open edits across busy, private, unlink, peer change, Pair overlay, and calendar dots without self persistence", async () => {
  const fixedNow = new Date(2026, 11, 16, 15, 0, 0);
  const partnerItem = {
    id: "partner-item-1",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "치과 예약",
      start: "19:00",
      end: "20:00",
    },
  };
  const partnerDraft = draftFromPartnerItem(partnerItem, fixedNow, "peer-a");
  assert.ok(partnerDraft);

  // 1. In Editor, partner-origin locks target to 상대, disables 나/우리 target change, hides kind switcher, and never emits self-entry
  const submitted = [];
  const editorHarness = mountInteractive(Editor, () => ({
    initialDraft: partnerDraft,
    isEditing: true,
    canPersistShared: true,
    now: fixedNow,
    onSubmitDraft: (res) => submitted.push(res),
  }));
  let editorTree = editorHarness.renderTree();
  assert.equal(
    editorHarness.findAll(
      editorTree,
      (n) => n.props?.accessibilityLabel === "기록 유형 변경",
    ).length,
    0,
  );
  const selfPill = editorHarness.findAll(
    editorTree,
    (n) => n.props?.accessibilityLabel === "나 일정",
  )[0];
  const ourPill = editorHarness.findAll(
    editorTree,
    (n) => n.props?.accessibilityLabel === "우리 일정",
  )[0];
  assert.equal(selfPill.props.disabled, true);
  assert.equal(ourPill.props.disabled, true);
  selfPill.props.onPress();
  ourPill.props.onPress();
  editorTree = editorHarness.renderTree();
  editorHarness
    .findAll(editorTree, (n) => n.props?.accessibilityLabel === "일정 제목")[0]
    .props.onChangeText("치과 예약 메모");
  editorTree = editorHarness.renderTree();
  await editorHarness
    .findAll(
      editorTree,
      (n) => n.props?.accessibilityLabel === "미리보기로 반영",
    )[0]
    .props.onPress();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].mode, "session-preview");
  assert.equal(submitted[0].draft.target, "상대");
  assert.equal(submitted[0].draft.source, "partner");

  const partnerPreview = {
    previewId: "pv-partner-1",
    originId: "partner-item-1",
    originSource: "partner",
    originPeerId: "peer-a",
    draft: { ...submitted[0].draft, previewId: "pv-partner-1" },
    reason: submitted[0].reason,
    updatedAt: 1,
  };
  const selfPreview = {
    previewId: "pv-self-1",
    originId: "self-item-1",
    originSource: "self",
    draft: {
      ...createEventDraft("2026-12-16", "나", fixedNow),
      id: "self-item-1",
      source: "self",
      title: "내 개인 메모",
      color: "mint",
    },
    reason: "색상",
    updatedAt: 1,
  };

  // Initial detail access active: preview kept, open edit allowed, dots visible on 상대/우리 only
  const detailSnap = {
    loaded: true,
    peerId: "peer-a",
    shared: [partnerItem],
  };
  assert.equal(
    reconcilePartnerOriginPreviews([partnerPreview, selfPreview], detailSnap)
      .length,
    2,
  );
  assert.equal(shouldRevokeOpenEditor(partnerDraft, detailSnap), false);
  assert.equal(
    calendarDotOnDay("2026-12-16", "나", [], [partnerPreview], detailSnap),
    "",
  );
  assert.equal(
    calendarDotOnDay("2026-12-16", "상대", [], [partnerPreview], detailSnap),
    "preview",
  );
  assert.equal(
    calendarDotOnDay("2026-12-16", "우리", [], [partnerPreview], detailSnap),
    "preview",
  );

  // Loss of detail access cases: busy, private/removed, unlink, and peer change (even with colliding item id!)
  const revokedSnapshots = [
    {
      name: "downgraded to busy",
      snap: {
        loaded: true,
        peerId: "peer-a",
        shared: [
          {
            id: "partner-item-1",
            body: { ...partnerItem.body, title: "바쁨" },
          },
        ],
      },
    },
    {
      name: "changed to private / omitted",
      snap: { loaded: true, peerId: "peer-a", shared: [] },
    },
    {
      name: "unlinked",
      snap: { loaded: true, peerId: "", shared: [] },
    },
    {
      name: "switched to different peer",
      snap: {
        loaded: true,
        peerId: "peer-b",
        shared: [
          {
            id: "partner-item-1",
            body: { ...partnerItem.body, title: "새 상대 일정" },
          },
        ],
      },
    },
  ];

  for (const { name, snap } of revokedSnapshots) {
    const kept = reconcilePartnerOriginPreviews(
      [partnerPreview, selfPreview],
      snap,
    );
    assert.equal(kept.length, 1, name);
    assert.equal(kept[0].previewId, "pv-self-1", name);
    assert.equal(shouldRevokeOpenEditor(partnerDraft, snap), true, name);
    assert.equal(
      calendarDotOnDay("2026-12-16", "상대", [], [partnerPreview], snap),
      "",
      name,
    );
    assert.equal(
      calendarDotOnDay("2026-12-16", "우리", [], [partnerPreview], snap),
      "",
      name,
    );
  }

  // Self target change to 우리 detaches self ID so original self record is never overwritten, and deleted self items drop stale previews
  const selfToShared = normalizeDraftTargetChange({
    ...selfPreview.draft,
    target: "우리",
  });
  assert.equal(selfToShared.id, undefined);
  assert.equal(selfToShared.source, "new");
  assert.equal(reconcileSelfPreviewsWithItems([selfPreview], []).length, 0);

  // 2. Pair component integration: stale partner preview NEVER hides a downgraded '바쁨' busy card
  let serverState = {
    peer: "peer-a",
    shared: [partnerItem],
    appointments: [],
  };
  const snapshotsSeen = [];
  mockBackend = {
    from(table) {
      if (table === "partners") {
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          async maybeSingle() {
            return {
              data: serverState.peer ? { peer: serverState.peer } : null,
              error: null,
            };
          },
        };
      }
      return {
        select() {
          return this;
        },
        eq() {
          return Promise.resolve({
            data: serverState.appointments,
            error: null,
          });
        },
      };
    },
    async rpc(fn) {
      if (fn === "shared_schedule") {
        return { data: serverState.shared, error: null };
      }
      return { data: null, error: null };
    },
  };

  try {
    let activePreviewsProp = [partnerPreview];
    const pairHarness = mountInteractive(Pair, () => ({
      owner: "user-1",
      date: "2026-12-16",
      online: true,
      tab: "상대",
      previews: activePreviewsProp,
      onEditPreview: () => {},
      onDeletePreview: () => {},
      onPartnerSnapshot: (snap) => {
        snapshotsSeen.push(snap);
      },
    }));

    pairHarness.renderTree();
    const stopTimer1 = pairHarness.flushEffects();
    await new Promise((r) => setTimeout(r, 15));
    stopTimer1();

    // While detail access holds, preview overlays original item cleanly
    let pairTree = pairHarness.renderTree();
    assert.ok(pairHarness.textOf(pairTree).includes("치과 예약 메모"));
    assert.equal(pairHarness.textOf(pairTree).includes("탭하여 편집"), false);

    // Partner downgrades item to busy ('바쁨') — even BEFORE parent updates previews prop, Pair revokes overlay and shows busy card!
    serverState = {
      peer: "peer-a",
      shared: [
        {
          id: "partner-item-1",
          body: { ...partnerItem.body, title: "바쁨" },
        },
      ],
      appointments: [],
    };
    const stopTimer2 = pairHarness.flushEffects();
    await new Promise((r) => setTimeout(r, 15));
    stopTimer2();

    pairTree = pairHarness.renderTree();
    const renderedText = pairHarness.textOf(pairTree);
    assert.equal(renderedText.includes("치과 예약"), false);
    assert.ok(renderedText.includes("바쁨"));
    assert.ok(renderedText.includes("바쁨만 공개"));
    assert.ok(snapshotsSeen.length >= 2);
    activePreviewsProp = reconcilePartnerOriginPreviews(
      activePreviewsProp,
      snapshotsSeen[snapshotsSeen.length - 1],
    );
    assert.equal(activePreviewsProp.length, 0);
  } finally {
    mockBackend = null;
  }
});

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
  }
}

test("slow appointment reads survive polling but not writes, view changes or unlink", async () => {
  const day = "2026-12-16";
  const reads = [];
  let peer = "peer";
  const authority = createPartnerAuthority("owner", () => ({
    from: (table) => ({
      select() { return this; },
      eq() {
        if (table === "partners") return this;
        const read = createDeferred();
        reads.push(read);
        return read.promise;
      },
      maybeSingle: async () => ({ data: { peer } }),
    }),
    rpc: async () => ({ data: [] }),
  }));
  const token = authority.attachView(day);
  const first = authority.refresh();
  await flushMicrotasks();
  const poll = authority.refresh({ viewToken: token });
  await flushMicrotasks();
  assert.equal(reads.length, 1);
  const rows = [{ id: "slow", day, title: "점심" }];
  reads[0].resolve({ data: rows });
  await Promise.all([first, poll]);
  assert.deepEqual(authority.getState().appointments, rows);

  const oldPeer = authority.refresh();
  await flushMicrotasks();
  peer = "new-peer";
  const newPeer = authority.refresh();
  await flushMicrotasks();
  reads[1].resolve({ data: rows });
  await oldPeer;
  assert.deepEqual(authority.getState().appointments, []);
  authority.detachView(token);
  authority.attachView("2026-12-17");
  reads[2].resolve({ data: rows });
  await newPeer;
  assert.deepEqual(authority.getState().appointments, []);

  const pending = authority.refresh();
  await flushMicrotasks();
  authority.confirmUnlink();
  reads[3].resolve({ data: rows });
  await pending;
  assert.deepEqual(authority.getState().appointments, []);
});

test("a delayed appointment query cannot delay revocation or overwrite a post-write list", async () => {
  const slow = createDeferred();
  const day = "2026-12-16";
  const item = { id: "p", body: { ...fresh(day), title: "상세 일정" } };
  let appointments = Promise.resolve({ data: [] });
  const authority = createPartnerAuthority("owner", () => ({
    from: (table) => ({
      select() { return this; },
      eq() { return table === "partners" ? this : appointments; },
      maybeSingle: async () => ({ data: { peer: "peer" } }),
    }),
    rpc: async () => ({ data: [structuredClone(item)] }),
  }));
  authority.attachView(day);
  await authority.refresh();
  assert.equal(hasPartnerDetailAccess("p", "peer", authority.getSnapshot()), true);

  item.body.title = "바쁨";
  appointments = slow.promise;
  const pending = authority.refresh();
  await flushMicrotasks();
  assert.equal(hasPartnerDetailAccess("p", "peer", authority.getSnapshot()), false);
  const latest = [{ id: "new", day, title: "새 약속" }];
  appointments = Promise.resolve({ data: latest });
  await authority.runAction(async () => ({ data: null, error: null }));
  slow.resolve({ data: [] });
  await pending;
  assert.deepEqual(authority.getState().appointments, latest);
});

test("P1 regression: shared authority invalidates reversed earlier poll/foreground responses and errors after unlink and unmount", async () => {
  const fixedNow = new Date(2026, 11, 16, 15, 0, 0);
  const partnerItem = {
    id: "partner-rev-1",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "상대 상세 일정",
      start: "18:00",
      end: "19:00",
    },
  };
  const apptRow = { id: "appt-rev-1", day: "2026-12-16", title: "저녁 약속" };

  const requestQueue = [];
  let partnersCursor = 0;
  let sharedCursor = 0;
  let apptCursor = 0;
  let leavePairCalls = 0;

  mockBackend = {
    from(table) {
      if (table === "partners") {
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          maybeSingle() {
            const round = requestQueue[partnersCursor++];
            return round.partners.promise;
          },
        };
      }
      return {
        select() {
          return this;
        },
        eq() {
          const round = requestQueue[apptCursor++];
          return round.appointments.promise;
        },
      };
    },
    rpc(fn) {
      if (fn === "shared_schedule") {
        const round = requestQueue[sharedCursor++];
        return round.shared.promise;
      }
      if (fn === "leave_pair") {
        leavePairCalls++;
        return Promise.resolve({ data: null, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };

  function enqueueRound() {
    const round = {
      partners: createDeferred(),
      shared: createDeferred(),
      appointments: createDeferred(),
    };
    requestQueue.push(round);
    return round;
  }

  try {
    const sharedAuth = createPartnerAuthority("user-1", () => mockBackend);
    let parentSnapshot = sharedAuth.getSnapshot();
    let storedPreviews = [
      {
        previewId: "pv-rev-partner",
        originId: "partner-rev-1",
        originSource: "partner",
        originPeerId: "peer-a",
        draft: {
          ...draftFromPartnerItem(partnerItem, fixedNow, "peer-a"),
          title: "상대 상세 수정본",
          previewId: "pv-rev-partner",
        },
        reason: "상대 일정",
        updatedAt: 1,
      },
    ];
    let editorState = {
      active: {
        key: "ed-1",
        baselineDraft: draftFromPartnerItem(partnerItem, fixedNow, "peer-a"),
        draft: {
          ...draftFromPartnerItem(partnerItem, fixedNow, "peer-a"),
          title: "열린 편집기 초안",
        },
        isEditing: true,
      },
      suspendedPartner: null,
    };

    const unsubParent = sharedAuth.subscribe((next) => {
      parentSnapshot = next.snapshot;
      storedPreviews = reconcilePartnerOriginPreviews(
        storedPreviews,
        next.snapshot,
      );
      editorState = reconcileEditorWithPartnerSnapshot(
        editorState,
        next.snapshot,
      );
    });

    const pairHarness = mountInteractive(Pair, () => ({
      owner: "user-1",
      date: "2026-12-16",
      online: true,
      tab: "우리",
      authority: sharedAuth,
      previews: visiblePreviewsForPartnerSnapshot(
        storedPreviews,
        parentSnapshot,
      ),
      onEditPartnerItem: () => {},
      onEditPreview: () => {},
      onDeletePreview: () => {},
    }));

    // 1. Initial mount loads connected peer-a state
    const initRound = enqueueRound();
    pairHarness.renderTree();
    const stopPair = pairHarness.flushEffects();
    initRound.partners.resolve({ data: { peer: "peer-a" }, error: null });
    initRound.shared.resolve({ data: [partnerItem], error: null });
    initRound.appointments.resolve({ data: [apptRow], error: null });
    await flushMicrotasks();

    assert.equal(parentSnapshot.peerId, "peer-a");
    assert.equal(storedPreviews.length, 1);
    assert.ok(editorState.active);
    let pairTree = pairHarness.renderTree();
    assert.ok(pairHarness.textOf(pairTree).includes("상대 상세 수정본"));
    assert.ok(pairHarness.textOf(pairTree).includes("저녁 약속"));
    assert.ok(pairHarness.textOf(pairTree).includes("연결 해제"));

    // 2. Earlier Pair poll AND earlier parent foreground refresh both start BEFORE unlink, and remain in flight
    const stalePollRound = enqueueRound();
    const stalePollPromise = sharedAuth.refresh({ date: "2026-12-16" });
    const staleForegroundRound = enqueueRound();
    // Parent foreground refresh while Pair is mounted ALSO fetches activeView.date appointments!
    const staleForegroundPromise = sharedAuth.refresh();

    // 3. User triggers unlink ('연결 해제' -> '해제') while stale requests are still pending
    lastAlert = null;
    pairHarness
      .findAll(
        pairTree,
        (n) => pairHarness.textOf(n) === "연결 해제" && n.props?.onPress,
      )[0]
      .props.onPress();
    assert.ok(lastAlert);
    const confirmBtn = lastAlert.buttons.find((b) => b.text === "해제");
    const postUnlinkRound = enqueueRound();
    confirmBtn.onPress();
    await flushMicrotasks();

    // Immediately after leave_pair succeeds (even before postUnlinkRound resolves!), peer and partner details are cleared
    assert.equal(leavePairCalls, 1);
    assert.equal(parentSnapshot.peerId, "");
    assert.equal(storedPreviews.length, 0);
    assert.equal(editorState.active, null);
    assert.equal(editorState.suspendedPartner, null);

    postUnlinkRound.partners.resolve({ data: null, error: null });
    postUnlinkRound.shared.resolve({ data: [], error: null });
    postUnlinkRound.appointments.resolve({ data: [], error: null });
    await flushMicrotasks();

    // 4. Now resolve the two stale pre-unlink requests out-of-order: one with revoked details, one with a stale error!
    staleForegroundRound.partners.resolve({
      data: { peer: "peer-a" },
      error: null,
    });
    staleForegroundRound.shared.resolve({ data: [partnerItem], error: null });
    staleForegroundRound.appointments.resolve({ data: [apptRow], error: null });
    stalePollRound.partners.reject(new Error("뒤늦은 이전 폴링 오류"));
    stalePollRound.shared.resolve({ data: [partnerItem], error: null });
    stalePollRound.appointments.resolve({ data: [apptRow], error: null });
    await Promise.all([stalePollPromise, staleForegroundPromise]);
    await flushMicrotasks();

    // Neither revoked partner details, edit access, appointments, nor stale error is restored!
    assert.equal(parentSnapshot.peerId, "");
    assert.equal(Boolean(parentSnapshot.suspended), false);
    assert.equal(parentSnapshot.shared.length, 0);
    assert.equal(
      hasPartnerDetailAccess("partner-rev-1", "peer-a", parentSnapshot),
      false,
    );
    pairTree = pairHarness.renderTree();
    const afterText = pairHarness.textOf(pairTree);
    assert.ok(afterText.includes("초대 코드 만들기"));
    assert.equal(afterText.includes("상대 상세"), false);
    assert.equal(afterText.includes("저녁 약속"), false);
    assert.equal(afterText.includes("연결 해제"), false);
    assert.equal(afterText.includes("뒤늦은 이전 폴링 오류"), false);

    // 5. Unmount invalidation: start a view-scoped poll via Pair re-effect, unmount Pair before completion, verify stale response ignored
    stopPair();
    const unmountRound = enqueueRound();
    pairHarness.renderTree();
    const stopRemounted = pairHarness.flushEffects();
    stopRemounted(); // unmount Pair while unmountRound is in flight!
    unmountRound.partners.resolve({ data: { peer: "peer-a" }, error: null });
    unmountRound.shared.resolve({ data: [partnerItem], error: null });
    unmountRound.appointments.resolve({ data: [apptRow], error: null });
    await flushMicrotasks();
    assert.equal(parentSnapshot.peerId, "");
    assert.equal(sharedAuth.getSnapshot().peerId, "");

    unsubParent();
    sharedAuth.dispose();
  } finally {
    mockBackend = null;
    lastAlert = null;
  }
});

test("P2 regression: transient partner/shared_schedule error suspends and hides editor, previews, and dots while retaining unsaved form state and restoring on revalidation", async () => {
  const fixedNow = new Date(2026, 11, 16, 15, 0, 0);
  const partnerItem = {
    id: "partner-trans-1",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "치과 예약",
      start: "19:00",
      end: "20:00",
    },
  };
  const partnerItem2 = {
    id: "partner-trans-2",
    body: {
      ...fresh("2026-12-17", "event"),
      title: "주말 브런치",
      start: "11:00",
      end: "13:00",
    },
  };
  const savedSelfItems = [
    {
      id: "self-saved-1",
      body: {
        ...fresh("2026-12-18", "event"),
        title: "내 근무",
        start: "09:00",
        end: "18:00",
      },
    },
  ];

  let nextResponse = {
    partners: () => Promise.resolve({ data: { peer: "peer-a" }, error: null }),
    shared: () =>
      Promise.resolve({ data: [partnerItem, partnerItem2], error: null }),
    appointments: () => Promise.resolve({ data: [], error: null }),
  };

  mockBackend = {
    from(table) {
      if (table === "partners") {
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          maybeSingle() {
            return nextResponse.partners();
          },
        };
      }
      return {
        select() {
          return this;
        },
        eq() {
          return nextResponse.appointments();
        },
      };
    },
    rpc(fn) {
      if (fn === "shared_schedule") return nextResponse.shared();
      return Promise.resolve({ data: null, error: null });
    },
  };

  try {
    const sharedAuth = createPartnerAuthority("user-1", () => mockBackend);
    let snapshot = sharedAuth.getSnapshot();

    const partnerPreview = {
      previewId: "pv-partner-keep",
      originId: "partner-trans-2",
      originSource: "partner",
      originPeerId: "peer-a",
      draft: {
        ...draftFromPartnerItem(partnerItem2, fixedNow, "peer-a"),
        title: "주말 브런치 미리보기",
        color: "peach",
        previewId: "pv-partner-keep",
      },
      reason: "상대 일정",
      updatedAt: 1,
    };
    const selfPreview = {
      previewId: "pv-self-keep",
      originId: "self-saved-2",
      originSource: "self",
      draft: {
        ...createEventDraft("2026-12-19", "나", fixedNow),
        id: "self-saved-2",
        source: "self",
        title: "개인 색상 일정",
        color: "mint",
        previewId: "pv-self-keep",
      },
      reason: "색상",
      updatedAt: 1,
    };
    const offlineSharedDraftPreview = {
      previewId: "pv-offline-new",
      originSource: "new",
      draft: {
        ...createEventDraft("2026-12-20", "우리", fixedNow),
        source: "new",
        title: "오프라인 우리 초안",
        place: "광화문",
        previewId: "pv-offline-new",
      },
      reason: "오프라인 연결 필요",
      updatedAt: 1,
    };

    let storedPreviews = [
      partnerPreview,
      selfPreview,
      offlineSharedDraftPreview,
    ];
    const initialPartnerDraft = draftFromPartnerItem(
      partnerItem,
      fixedNow,
      "peer-a",
    );
    let editorState = {
      active: {
        key: "partner-ed-init",
        baselineDraft: initialPartnerDraft,
        draft: initialPartnerDraft,
        isEditing: true,
      },
      suspendedPartner: null,
    };

    sharedAuth.subscribe((next) => {
      snapshot = next.snapshot;
      storedPreviews = reconcilePartnerOriginPreviews(
        storedPreviews,
        next.snapshot,
      );
      editorState = reconcileEditorWithPartnerSnapshot(
        editorState,
        next.snapshot,
        () => "partner-ed-restored",
      );
    });

    // Initial validation succeeds
    await sharedAuth.refresh({ date: "2026-12-17" });
    assert.equal(snapshot.peerId, "peer-a");
    assert.equal(Boolean(snapshot.suspended), false);

    // User opens Editor on partnerItem and makes multiple UNSAVED edits
    const openEditorHarness = mountInteractive(Editor, () => {
      const targetSession = editorState.active ?? editorState.suspendedPartner;
      return {
        initialDraft: targetSession.draft,
        baselineDraft: targetSession.baselineDraft,
        isEditing: true,
        suspended: Boolean(snapshot.suspended),
        now: fixedNow,
        onDraftChange: (nextDraft) => {
          if (editorState.active) {
            editorState = {
              ...editorState,
              active: { ...editorState.active, draft: nextDraft },
            };
          }
        },
      };
    });

    let edTree = openEditorHarness.renderTree();
    openEditorHarness
      .findAll(edTree, (n) => n.props?.accessibilityLabel === "일정 제목")[0]
      .props.onChangeText("치과 예약 (미저장 수정)");
    openEditorHarness
      .findAll(edTree, (n) => n.props?.accessibilityLabel === "장소")[0]
      .props.onChangeText("강남역 3번 출구");
    openEditorHarness
      .findAll(edTree, (n) => n.props?.accessibilityLabel === "설명")[0]
      .props.onChangeText("신분증 지참");
    openEditorHarness
      .findAll(edTree, (n) => n.props?.accessibilityLabel === "색상 라벤더")[0]
      .props.onPress();
    edTree = openEditorHarness.renderTree();
    assert.equal(editorState.active.draft.title, "치과 예약 (미저장 수정)");
    assert.equal(editorState.active.draft.place, "강남역 3번 출구");
    assert.equal(editorState.active.draft.color, "lavender");

    // Mount Pair on 2026-12-17 to verify partner details & partner preview are visible before error
    const pairHarness = mountInteractive(Pair, () => ({
      owner: "user-1",
      date: "2026-12-17",
      online: true,
      tab: "상대",
      authority: sharedAuth,
      previews: visiblePreviewsForPartnerSnapshot(storedPreviews, snapshot),
      onEditPreview: () => {},
      onDeletePreview: () => {},
    }));
    pairHarness.renderTree();
    let stopPair = pairHarness.flushEffects();
    await flushMicrotasks();
    stopPair();
    assert.ok(
      pairHarness.textOf(pairHarness.renderTree()).includes("주말 브런치 미리보기"),
    );
    assert.equal(
      calendarDotOnDay("2026-12-17", "상대", savedSelfItems, storedPreviews, snapshot),
      "preview",
    );

    // 1. Transient error on shared_schedule (rejected promise) AND then on partners (returned error)
    for (const transientCase of [
      {
        label: "shared_schedule rejected",
        setup: () => {
          nextResponse = {
            partners: () =>
              Promise.resolve({ data: { peer: "peer-a" }, error: null }),
            shared: () => Promise.reject(new Error("일시적 공유 조회 끊김")),
            appointments: () => Promise.resolve({ data: [], error: null }),
          };
        },
        expectedErr: "일시적 공유 조회 끊김",
      },
      {
        label: "partners error object",
        setup: () => {
          nextResponse = {
            partners: () =>
              Promise.resolve({
                data: null,
                error: { message: "일시적 파트너 연결 지연" },
              }),
            shared: () =>
              Promise.resolve({
                data: [partnerItem, partnerItem2],
                error: null,
              }),
            appointments: () => Promise.resolve({ data: [], error: null }),
          };
        },
        expectedErr: "일시적 파트너 연결 지연",
      },
    ]) {
      transientCase.setup();
      await sharedAuth.refresh({ date: "2026-12-17" });

      // Access suspended: open editor hidden, partner previews & partner dots hidden, Pair partner cards hidden
      assert.equal(snapshot.suspended, true, transientCase.label);
      assert.equal(
        hasPartnerDetailAccess("partner-trans-1", "peer-a", snapshot),
        false,
        transientCase.label,
      );
      assert.equal(editorState.active, null, transientCase.label);
      assert.ok(editorState.suspendedPartner, transientCase.label);
      assert.equal(
        editorState.suspendedPartner.draft.title,
        "치과 예약 (미저장 수정)",
        transientCase.label,
      );
      assert.equal(openEditorHarness.renderTree(), null, transientCase.label);

      // Stored previews retain partnerPreview, while visible previews and calendar dots hide ONLY partnerPreview!
      assert.equal(storedPreviews.length, 3, transientCase.label);
      const visibleNow = visiblePreviewsForPartnerSnapshot(
        storedPreviews,
        snapshot,
      );
      assert.equal(visibleNow.length, 2, transientCase.label);
      assert.equal(
        visibleNow.some((p) => p.previewId === "pv-partner-keep"),
        false,
        transientCase.label,
      );
      assert.equal(
        calendarDotOnDay(
          "2026-12-17",
          "상대",
          savedSelfItems,
          storedPreviews,
          snapshot,
        ),
        "",
        transientCase.label,
      );
      assert.equal(
        calendarDotOnDay(
          "2026-12-17",
          "우리",
          savedSelfItems,
          storedPreviews,
          snapshot,
        ),
        "",
        transientCase.label,
      );

      // Personal saved items, personal preview, and offline 'new' draft remain completely unaffected!
      assert.equal(
        calendarDotOnDay(
          "2026-12-18",
          "나",
          savedSelfItems,
          storedPreviews,
          snapshot,
        ),
        "saved",
        transientCase.label,
      );
      assert.equal(
        calendarDotOnDay(
          "2026-12-19",
          "나",
          savedSelfItems,
          storedPreviews,
          snapshot,
        ),
        "preview",
        transientCase.label,
      );
      assert.equal(
        calendarDotOnDay(
          "2026-12-20",
          "우리",
          savedSelfItems,
          storedPreviews,
          snapshot,
        ),
        "preview",
        transientCase.label,
      );

      // Pair hides partner cards, partner previews, and invite/unlink buttons while showing transient error
      stopPair = pairHarness.flushEffects();
      await flushMicrotasks();
      stopPair();
      const suspendedPairText = pairHarness.textOf(pairHarness.renderTree());
      assert.ok(
        suspendedPairText.includes(transientCase.expectedErr),
        transientCase.label,
      );
      assert.equal(
        suspendedPairText.includes("주말 브런치"),
        false,
        transientCase.label,
      );
      assert.equal(
        suspendedPairText.includes("연결 해제"),
        false,
        transientCase.label,
      );
      assert.equal(
        suspendedPairText.includes("초대 코드 만들기"),
        false,
        transientCase.label,
      );
    }

    // Also verify a personal open Editor is NEVER hidden or suspended by a transient partner error
    const personalSession = {
      key: "self-ed-1",
      baselineDraft: createEventDraft("2026-12-18", "나", fixedNow),
      draft: {
        ...createEventDraft("2026-12-18", "나", fixedNow),
        title: "내 개인 일정 작성중",
      },
      isEditing: false,
    };
    const personalDuringOutage = reconcileEditorWithPartnerSnapshot(
      {
        active: personalSession,
        suspendedPartner: editorState.suspendedPartner,
      },
      snapshot,
    );
    assert.equal(
      personalDuringOutage.active?.draft.title,
      "내 개인 일정 작성중",
    );
    assert.ok(personalDuringOutage.suspendedPartner);

    // 2. Revalidation succeeds and still authorizes peer-a + detail items -> restores unsaved form state AND partner preview!
    nextResponse = {
      partners: () =>
        Promise.resolve({ data: { peer: "peer-a" }, error: null }),
      shared: () =>
        Promise.resolve({ data: [partnerItem, partnerItem2], error: null }),
      appointments: () => Promise.resolve({ data: [], error: null }),
    };
    stopPair = pairHarness.flushEffects();
    await flushMicrotasks();
    stopPair();

    assert.equal(Boolean(snapshot.suspended), false);
    assert.equal(snapshot.peerId, "peer-a");
    assert.equal(editorState.suspendedPartner, null);
    assert.ok(editorState.active);
    assert.equal(editorState.active.key, "partner-ed-restored");
    assert.equal(editorState.active.draft.title, "치과 예약 (미저장 수정)");
    assert.equal(editorState.active.draft.place, "강남역 3번 출구");
    assert.equal(editorState.active.draft.description, "신분증 지참");
    assert.equal(editorState.active.draft.color, "lavender");

    // Restored Editor renders all unsaved form fields AND preserves dirty discard confirmation against original baseline!
    let closedRestored = 0;
    const restoredEditorHarness = mountInteractive(Editor, () => ({
      initialDraft: editorState.active.draft,
      baselineDraft: editorState.active.baselineDraft,
      isEditing: true,
      now: fixedNow,
      close: () => {
        closedRestored++;
      },
    }));
    let restoredTree = restoredEditorHarness.renderTree();
    const titleNode = restoredEditorHarness.findAll(
      restoredTree,
      (n) => n.props?.accessibilityLabel === "일정 제목",
    )[0];
    const placeNode = restoredEditorHarness.findAll(
      restoredTree,
      (n) => n.props?.accessibilityLabel === "장소",
    )[0];
    const descNode = restoredEditorHarness.findAll(
      restoredTree,
      (n) => n.props?.accessibilityLabel === "설명",
    )[0];
    assert.equal(titleNode.props.value, "치과 예약 (미저장 수정)");
    assert.equal(placeNode.props.value, "강남역 3번 출구");
    assert.equal(descNode.props.value, "신분증 지참");
    assert.ok(restoredEditorHarness.textOf(restoredTree).includes("라벤더"));

    restoredEditorHarness
      .findAll(restoredTree, (n) => n.props?.accessibilityLabel === "닫기")[0]
      .props.onPress();
    restoredTree = restoredEditorHarness.renderTree();
    assert.equal(closedRestored, 0);
    assert.ok(
      restoredEditorHarness
        .textOf(restoredTree)
        .includes("작성 중인 내용을 닫을까요?"),
    );

    // Partner preview and calendar dots are restored too
    assert.equal(
      calendarDotOnDay(
        "2026-12-17",
        "상대",
        savedSelfItems,
        storedPreviews,
        snapshot,
      ),
      "preview",
    );
    const restoredPairText = pairHarness.textOf(pairHarness.renderTree());
    assert.ok(restoredPairText.includes("주말 브런치 미리보기"));
    assert.ok(restoredPairText.includes("연결 해제"));

    sharedAuth.dispose();
  } finally {
    mockBackend = null;
  }
});

test("P2 regression: appointment-only errors and rejected promises do not revoke or suspend partner access, open editor, or partner previews", async () => {
  const fixedNow = new Date(2026, 11, 16, 15, 0, 0);
  const partnerItem = {
    id: "partner-appt-sep-1",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "전시회 관람",
      start: "14:00",
      end: "16:00",
    },
  };
  let apptBehavior = () =>
    Promise.resolve({
      data: [{ id: "a-1", day: "2026-12-16", title: "공동 저녁" }],
      error: null,
    });

  mockBackend = {
    from(table) {
      if (table === "partners") {
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          maybeSingle() {
            return Promise.resolve({ data: { peer: "peer-a" }, error: null });
          },
        };
      }
      return {
        select() {
          return this;
        },
        eq() {
          return apptBehavior();
        },
      };
    },
    rpc(fn) {
      if (fn === "shared_schedule") {
        return Promise.resolve({ data: [partnerItem], error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };

  try {
    const sharedAuth = createPartnerAuthority("user-1", () => mockBackend);
    let snapshot = sharedAuth.getSnapshot();
    const partnerDraft = draftFromPartnerItem(partnerItem, fixedNow, "peer-a");
    let storedPreviews = [
      {
        previewId: "pv-appt-sep",
        originId: "partner-appt-sep-1",
        originSource: "partner",
        originPeerId: "peer-a",
        draft: {
          ...partnerDraft,
          title: "전시회 관람 (메모)",
          previewId: "pv-appt-sep",
        },
        reason: "상대 일정",
        updatedAt: 1,
      },
    ];
    let editorState = {
      active: {
        key: "ed-appt-sep",
        baselineDraft: partnerDraft,
        draft: { ...partnerDraft, place: "삼청동" },
        isEditing: true,
      },
      suspendedPartner: null,
    };

    sharedAuth.subscribe((next) => {
      snapshot = next.snapshot;
      storedPreviews = reconcilePartnerOriginPreviews(
        storedPreviews,
        next.snapshot,
      );
      editorState = reconcileEditorWithPartnerSnapshot(
        editorState,
        next.snapshot,
      );
    });

    const pairHarness = mountInteractive(Pair, () => ({
      owner: "user-1",
      date: "2026-12-16",
      online: true,
      tab: "우리",
      authority: sharedAuth,
      previews: visiblePreviewsForPartnerSnapshot(storedPreviews, snapshot),
      onEditPreview: () => {},
      onDeletePreview: () => {},
    }));

    pairHarness.renderTree();
    let stop = pairHarness.flushEffects();
    await flushMicrotasks();
    stop();
    assert.ok(pairHarness.textOf(pairHarness.renderTree()).includes("공동 저녁"));

    for (const failure of [
      {
        label: "appointments error object",
        fn: () =>
          Promise.resolve({
            data: null,
            error: { message: "공동 약속 조회 오류" },
          }),
        msg: "공동 약속 조회 오류",
      },
      {
        label: "appointments rejected promise",
        fn: () => Promise.reject(new Error("공동 약속 소켓 끊김")),
        msg: "공동 약속 소켓 끊김",
      },
    ]) {
      apptBehavior = failure.fn;
      stop = pairHarness.flushEffects();
      await flushMicrotasks();
      stop();

      assert.equal(Boolean(snapshot.suspended), false, failure.label);
      assert.equal(snapshot.peerId, "peer-a", failure.label);
      assert.equal(
        hasPartnerDetailAccess("partner-appt-sep-1", "peer-a", snapshot),
        true,
        failure.label,
      );
      assert.equal(editorState.suspendedPartner, null, failure.label);
      assert.equal(editorState.active?.draft.place, "삼청동", failure.label);
      assert.equal(storedPreviews.length, 1, failure.label);
      assert.equal(
        calendarDotOnDay("2026-12-16", "상대", [], storedPreviews, snapshot),
        "preview",
        failure.label,
      );

      const text = pairHarness.textOf(pairHarness.renderTree());
      assert.ok(text.includes(failure.msg), failure.label);
      assert.ok(text.includes("전시회 관람 (메모)"), failure.label);
      assert.ok(text.includes("연결 해제"), failure.label);
      assert.equal(text.includes("공동 저녁"), false, failure.label);
    }

    sharedAuth.dispose();
  } finally {
    mockBackend = null;
  }
});

test("P2 regression: confirmed revoke after transient error permanently purges retained unsaved form state and partner previews while keeping personal/offline drafts", async () => {
  const fixedNow = new Date(2026, 11, 16, 15, 0, 0);
  const partnerItem = {
    id: "partner-purge-1",
    body: {
      ...fresh("2026-12-16", "event"),
      title: "콘서트 예매",
      start: "20:00",
      end: "22:00",
    },
  };

  const revokeCases = [
    {
      name: "confirmed unlink",
      partners: { data: null, error: null },
      shared: { data: [], error: null },
    },
    {
      name: "peer change with colliding item id",
      partners: { data: { peer: "peer-b" }, error: null },
      shared: { data: [partnerItem], error: null },
    },
    {
      name: "downgraded to busy",
      partners: { data: { peer: "peer-a" }, error: null },
      shared: {
        data: [
          {
            id: "partner-purge-1",
            body: { ...partnerItem.body, title: "바쁨" },
          },
        ],
        error: null,
      },
    },
    {
      name: "changed to private / omitted",
      partners: { data: { peer: "peer-a" }, error: null },
      shared: { data: [], error: null },
    },
  ];

  for (const revokeCase of revokeCases) {
    let mode = "authorized";
    mockBackend = {
      from(table) {
        if (table === "partners") {
          return {
            select() {
              return this;
            },
            eq() {
              return this;
            },
            maybeSingle() {
              if (mode === "transient") {
                return Promise.reject(new Error("transient network drop"));
              }
              if (mode === "revoked") {
                return Promise.resolve(revokeCase.partners);
              }
              return Promise.resolve({ data: { peer: "peer-a" }, error: null });
            },
          };
        }
        return {
          select() {
            return this;
          },
          eq() {
            return Promise.resolve({ data: [], error: null });
          },
        };
      },
      rpc(fn) {
        if (fn === "shared_schedule") {
          if (mode === "transient") {
            return Promise.reject(new Error("transient network drop"));
          }
          if (mode === "revoked") {
            return Promise.resolve(revokeCase.shared);
          }
          return Promise.resolve({ data: [partnerItem], error: null });
        }
        return Promise.resolve({ data: null, error: null });
      },
    };

    try {
      const auth = createPartnerAuthority("user-1", () => mockBackend);
      const baseDraft = draftFromPartnerItem(partnerItem, fixedNow, "peer-a");
      let previews = [
        {
          previewId: "pv-partner-purge",
          originId: "partner-purge-1",
          originSource: "partner",
          originPeerId: "peer-a",
          draft: {
            ...baseDraft,
            title: "콘서트 예매 수정",
            previewId: "pv-partner-purge",
          },
          reason: "상대 일정",
          updatedAt: 1,
        },
        {
          previewId: "pv-self-survive",
          originId: "self-1",
          originSource: "self",
          draft: {
            ...createEventDraft("2026-12-16", "나", fixedNow),
            id: "self-1",
            source: "self",
            title: "개인 일정 유지",
            color: "sky",
            previewId: "pv-self-survive",
          },
          reason: "색상",
          updatedAt: 1,
        },
        {
          previewId: "pv-offline-survive",
          originSource: "new",
          draft: {
            ...createEventDraft("2026-12-16", "우리", fixedNow),
            source: "new",
            title: "오프라인 초안 유지",
            previewId: "pv-offline-survive",
          },
          reason: "온라인 연결 필요",
          updatedAt: 1,
        },
      ];
      let editorState = {
        active: {
          key: "ed-purge",
          baselineDraft: baseDraft,
          draft: {
            ...baseDraft,
            title: "콘서트 예매 미저장 초안",
            place: "올림픽공원",
          },
          isEditing: true,
        },
        suspendedPartner: null,
      };

      auth.subscribe((next) => {
        previews = reconcilePartnerOriginPreviews(previews, next.snapshot);
        editorState = reconcileEditorWithPartnerSnapshot(
          editorState,
          next.snapshot,
        );
      });

      // Step 1: Authorized
      await auth.refresh();
      assert.equal(previews.length, 3, revokeCase.name);
      assert.ok(editorState.active, revokeCase.name);

      // Step 2: Transient error suspends & retains both
      mode = "transient";
      await auth.refresh();
      assert.equal(auth.getSnapshot().suspended, true, revokeCase.name);
      assert.equal(previews.length, 3, revokeCase.name);
      assert.equal(editorState.active, null, revokeCase.name);
      assert.equal(
        editorState.suspendedPartner?.draft.place,
        "올림픽공원",
        revokeCase.name,
      );

      // Step 3: Confirmed revoke permanently purges partner preview & suspended editor while keeping self & offline drafts
      mode = "revoked";
      await auth.refresh();
      assert.equal(
        Boolean(auth.getSnapshot().suspended),
        false,
        revokeCase.name,
      );
      assert.equal(previews.length, 2, revokeCase.name);
      assert.deepEqual(
        previews.map((p) => p.previewId),
        ["pv-self-survive", "pv-offline-survive"],
        revokeCase.name,
      );
      assert.equal(editorState.active, null, revokeCase.name);
      assert.equal(editorState.suspendedPartner, null, revokeCase.name);

      // Step 4: Even if peer-a later re-shares detail, purged unsaved form state and purged preview never resurrect
      mode = "authorized";
      await auth.refresh();
      assert.equal(previews.length, 2, revokeCase.name);
      assert.equal(editorState.active, null, revokeCase.name);
      assert.equal(editorState.suspendedPartner, null, revokeCase.name);

      auth.dispose();
    } finally {
      mockBackend = null;
    }
  }
});

test("AddRecordSheet web Modal keyboard focus entry, Tab/Shift+Tab trap, Escape dismissal, focus return to + 추가, and native preservation", () => {
  const prevDocument = global.document;
  const origOS = rnMock.Platform.OS;

  function assignRef(ref, value) {
    if (!ref) return;
    if (typeof ref === "function") ref(value);
    else if (typeof ref === "object") ref.current = value;
  }

  try {
    // 1. Native iOS preserves non-Modal inline overlay and button backdrop
    rnMock.Platform.OS = "ios";
    const nativeSheet = mountInteractive(AddRecordSheet, () => ({
      onSelect: () => {},
      onClose: () => {},
    }));
    const nativeTree = nativeSheet.renderTree();
    assert.equal(nativeTree.props.accessibilityViewIsModal, true);
    assert.equal(nativeTree.props.transparent, undefined);
    const nativeBackdrop = nativeSheet.findAll(
      nativeTree,
      (n) => n.props?.accessibilityLabel === "시트 닫기",
    )[0];
    assert.equal(nativeBackdrop.props.accessibilityRole, "button");

    // 2. Web wraps in transparent Modal with onRequestClose, traps Tab/Shift+Tab, dismisses on Escape/backdrop/X, selects 6 kinds, and restores focus to + 추가
    rnMock.Platform.OS = "web";
    const listeners = new Map();
    const docStub = {
      body: { id: "body" },
      documentElement: { id: "html" },
      activeElement: null,
      contains: () => true,
      querySelectorAll: () => [plusTrigger],
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
    };
    const makeFocusable = (label, onFocusCb, onBlurCb) => {
      const node = {
        label,
        textContent: label,
        scrolled: 0,
        focus() {
          const prev = docStub.activeElement;
          if (prev && prev !== node && typeof prev._onBlur === "function") {
            prev._onBlur();
          }
          docStub.activeElement = node;
          if (typeof node._onFocus === "function") node._onFocus();
        },
        scrollIntoView() {
          node.scrolled++;
        },
        _onFocus: onFocusCb,
        _onBlur: onBlurCb,
      };
      return node;
    };
    const plusTrigger = makeFocusable("+ 추가");
    docStub.activeElement = plusTrigger;
    global.document = docStub;

    let closeCalls = 0;
    const selectedKinds = [];
    const webSheet = mountInteractive(AddRecordSheet, () => ({
      onClose: () => {
        closeCalls++;
      },
      onSelect: (k) => {
        selectedKinds.push(k);
      },
    }));

    let tree = webSheet.renderTree();
    // Root host is React Native Modal configured for web overlay
    assert.equal(tree.props.visible, true);
    assert.equal(tree.props.transparent, true);
    assert.equal(tree.props.animationType, "none");
    assert.equal(tree.props.accessibilityLabel, "기록 추가");
    assert.equal(typeof tree.props.onRequestClose, "function");

    const webBackdrop = webSheet.findAll(
      tree,
      (n) => n.props?.accessibilityLabel === "시트 닫기",
    )[0];
    assert.equal(webBackdrop.props.tabIndex, null);
    assert.equal(webBackdrop.props["aria-hidden"], true);

    const closeBtnHost = webSheet.findAll(
      tree,
      (n) => n.props?.accessibilityLabel === "닫기",
    )[0];
    const optionHosts = KIND_OPTIONS.map(
      (opt) =>
        webSheet.findAll(
          tree,
          (n) => n.props?.accessibilityLabel === opt.label,
        )[0],
    );
    assert.equal(optionHosts.length, 6);

    const closeDom = makeFocusable(
      "닫기",
      closeBtnHost.props.onFocus,
      closeBtnHost.props.onBlur,
    );
    assignRef(closeBtnHost.props.ref, closeDom);
    const optionDoms = optionHosts.map((host, i) => {
      const dom = makeFocusable(
        KIND_OPTIONS[i].label,
        host.props.onFocus,
        host.props.onBlur,
      );
      assignRef(host.props.ref, dom);
      return dom;
    });

    // Mount effect enters sheet immediately onto 닫기
    const unmount = webSheet.flushEffects();
    assert.equal(docStub.activeElement, closeDom);

    // Focused control gets visible brand focus ring on web
    tree = webSheet.renderTree();
    const focusedCloseHost = webSheet.findAll(
      tree,
      (n) => n.props?.accessibilityLabel === "닫기",
    )[0];
    assert.equal(
      flattenStyle(focusedCloseHost.props.style).outlineColor,
      c.accent,
    );

    const dispatchKey = (key, extra = {}) => {
      let prevented = false;
      let stopped = false;
      const ev = {
        key,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        ...extra,
        preventDefault() {
          prevented = true;
        },
        stopPropagation() {
          stopped = true;
        },
      };
      for (const fn of [...(listeners.get("keydown") || [])]) fn(ev);
      return { prevented, stopped };
    };

    // Tab cycles forward through all 6 kinds and wraps back to 닫기
    const expectedOrder = [closeDom, ...optionDoms];
    for (let step = 1; step <= expectedOrder.length; step++) {
      const res = dispatchKey("Tab");
      assert.equal(res.prevented, true);
      assert.equal(
        docStub.activeElement,
        expectedOrder[step % expectedOrder.length],
      );
    }
    assert.equal(docStub.activeElement, closeDom);

    // Shift+Tab from 닫기 wraps to last kind (근무 코드) and walks backward back to 닫기
    for (let step = expectedOrder.length - 1; step >= 0; step--) {
      const res = dispatchKey("Tab", { shiftKey: true });
      assert.equal(res.prevented, true);
      assert.equal(docStub.activeElement, expectedOrder[step]);
    }
    assert.equal(docStub.activeElement, closeDom);

    // Backdrop, X button, Modal.onRequestClose, and 6 kind options all remain functional
    webBackdrop.props.onPress();
    closeBtnHost.props.onPress();
    tree.props.onRequestClose();
    assert.equal(closeCalls, 3);

    for (const host of optionHosts) host.props.onPress();
    assert.deepEqual(selectedKinds, [
      "event",
      "shift",
      "todo",
      "countdown",
      "journal",
      "code",
    ]);

    // Escape dismisses sheet and unmount returns focus to + 추가
    const escRes = dispatchKey("Escape");
    assert.equal(escRes.prevented, true);
    assert.equal(escRes.stopped, true);
    assert.equal(closeCalls, 4);

    unmount();
    assert.equal(docStub.activeElement, plusTrigger);
    assert.equal((listeners.get("keydown") || new Set()).size, 0);

    // Fallback: even if activeElement was body on open (e.g. Safari mouse click), unmount restores focus to + 추가
    docStub.activeElement = docStub.body;
    const fallbackSheet = mountInteractive(AddRecordSheet, () => ({
      onClose: () => {},
      onSelect: () => {},
    }));
    const fbTree = fallbackSheet.renderTree();
    const fbCloseHost = fallbackSheet.findAll(
      fbTree,
      (n) => n.props?.accessibilityLabel === "닫기",
    )[0];
    assignRef(fbCloseHost.props.ref, closeDom);
    const fbUnmount = fallbackSheet.flushEffects();
    assert.equal(docStub.activeElement, closeDom);
    fbUnmount();
    assert.equal(docStub.activeElement, plusTrigger);
  } finally {
    rnMock.Platform.OS = origOS;
    global.document = prevDocument;
  }
});

test("FabQuickActions exposes all 6 kinds incl 근무 with web Tab/Shift+Tab trap, Escape dismissal, focus return, and direct select", () => {
  const prevDocument = global.document;
  const origOS = rnMock.Platform.OS;

  function assignRef(ref, value) {
    if (!ref) return;
    if (typeof ref === "function") ref(value);
    else if (typeof ref === "object") ref.current = value;
  }

  try {
    rnMock.Platform.OS = "web";
    assert.deepEqual(
      FAB_MENU_ITEMS.map((m) => [m.action, m.label]),
      [
        ["event", "일정"],
        ["shift", "근무"],
        ["journal", "하루 기록"],
        ["todo", "투두"],
        ["countdown", "디데이"],
        ["code", "근무코드 추가"],
      ],
    );

    const listeners = new Map();
    const docStub = {
      body: { id: "body" },
      documentElement: { id: "html" },
      activeElement: null,
      contains: () => true,
      querySelectorAll: () => [],
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
    };
    const makeFocusable = (label, onFocusCb, onBlurCb) => {
      const node = {
        label,
        textContent: label,
        scrolled: 0,
        getAttribute(attr) {
          return attr === "aria-label" ? label : null;
        },
        focus() {
          const prev = docStub.activeElement;
          if (prev && prev !== node && typeof prev._onBlur === "function") {
            prev._onBlur();
          }
          docStub.activeElement = node;
          if (typeof node._onFocus === "function") node._onFocus();
        },
        scrollIntoView() {
          node.scrolled++;
        },
        _onFocus: onFocusCb,
        _onBlur: onBlurCb,
      };
      return node;
    };

    global.document = docStub;
    let isOpen = true;
    let closeCalls = 0;
    const selected = [];

    const harness = mountInteractive(FabQuickActions, () => ({
      open: isOpen,
      fabBottom: 20,
      onToggle: () => {
        isOpen = true;
      },
      onClose: () => {
        closeCalls++;
        isOpen = false;
      },
      onSelect: (kind) => {
        selected.push(kind);
        isOpen = false;
      },
    }));

    let tree = harness.renderTree();
    const backdrop = harness.findAll(
      tree,
      (n) =>
        n.props?.accessibilityLabel === "추가 메뉴 닫기" &&
        n.props?.["aria-hidden"] === true,
    )[0];
    assert.ok(backdrop);
    assert.equal(backdrop.props.tabIndex, null);

    const fabHost = harness.findAll(
      tree,
      (n) =>
        n.props?.accessibilityLabel === "추가 메뉴 닫기" &&
        n.props?.accessibilityRole === "button",
    )[0];
    assert.ok(fabHost);

    const optionHosts = FAB_MENU_ITEMS.map(
      (m) =>
        harness.findAll(
          tree,
          (n) => n.props?.accessibilityLabel === m.label,
        )[0],
    );
    assert.equal(optionHosts.length, 6);

    const fabDom = makeFocusable(
      "빠른 추가 열기",
      fabHost.props.onFocus,
      fabHost.props.onBlur,
    );
    assignRef(fabHost.props.ref, fabDom);
    docStub.activeElement = fabDom;

    const optionDoms = optionHosts.map((host, idx) => {
      const dom = makeFocusable(
        FAB_MENU_ITEMS[idx].label,
        host.props.onFocus,
        host.props.onBlur,
      );
      assignRef(host.props.ref, dom);
      return dom;
    });

    // Opening enters focus immediately onto first quick action ('일정') with brand focus outline
    let cleanup = harness.flushEffects();
    assert.equal(docStub.activeElement, optionDoms[0]);

    tree = harness.renderTree();
    const focusedEventHost = harness.findAll(
      tree,
      (n) => n.props?.accessibilityLabel === "일정",
    )[0];
    assert.equal(
      flattenStyle(focusedEventHost.props.style).outlineColor,
      c.accent,
    );

    const dispatchKey = (key, extra = {}) => {
      let prevented = false;
      let stopped = false;
      const ev = {
        key,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        ...extra,
        preventDefault() {
          prevented = true;
        },
        stopPropagation() {
          stopped = true;
        },
      };
      for (const fn of [...(listeners.get("keydown") || [])]) fn(ev);
      return { prevented, stopped };
    };

    // Tab cycles forward across all 6 kinds + FAB close button and wraps back to '일정'
    const cycleOrder = [...optionDoms, fabDom];
    for (let step = 1; step <= cycleOrder.length; step++) {
      const res = dispatchKey("Tab");
      assert.equal(res.prevented, true);
      assert.equal(docStub.activeElement, cycleOrder[step % cycleOrder.length]);
    }
    assert.equal(docStub.activeElement, optionDoms[0]);

    // Shift+Tab wraps backward to FAB close button and walks back to '일정'
    for (let step = cycleOrder.length - 1; step >= 0; step--) {
      const res = dispatchKey("Tab", { shiftKey: true });
      assert.equal(res.prevented, true);
      assert.equal(docStub.activeElement, cycleOrder[step]);
    }
    assert.equal(docStub.activeElement, optionDoms[0]);

    // Escape dismisses quick-add menu and cleanup restores focus to FAB trigger
    const escRes = dispatchKey("Escape");
    assert.equal(escRes.prevented, true);
    assert.equal(escRes.stopped, true);
    assert.equal(closeCalls, 1);
    cleanup();
    assert.equal(docStub.activeElement, fabDom);

    // Selecting '일정' invokes onSelect("event") and does NOT yank focus back to FAB trigger
    isOpen = true;
    tree = harness.renderTree();
    const reopenedFabHost = harness.findAll(
      tree,
      (n) =>
        n.props?.accessibilityLabel === "추가 메뉴 닫기" &&
        n.props?.accessibilityRole === "button",
    )[0];
    assignRef(reopenedFabHost.props.ref, fabDom);
    const reopenedOptionHosts = FAB_MENU_ITEMS.map(
      (m) =>
        harness.findAll(
          tree,
          (n) => n.props?.accessibilityLabel === m.label,
        )[0],
    );
    reopenedOptionHosts.forEach((h, i) => assignRef(h.props.ref, optionDoms[i]));
    cleanup = harness.flushEffects();
    assert.equal(docStub.activeElement, optionDoms[0]);

    reopenedOptionHosts[0].props.onPress();
    assert.deepEqual(selected, ["event"]);
    cleanup();
    assert.equal(docStub.activeElement, optionDoms[0]);
  } finally {
    rnMock.Platform.OS = origOS;
    global.document = prevDocument;
  }
});

test("Redesigned Calendar integrates WebAppFrame, no header combo, lunar DayPanel, FAB 일정 direct new Editor, existing day edits, session previews, and /editor-preview", async () => {
  const owner = randomUUID();
  const store = new CalendarStore(owner);
  const baseDay = "2026-12-17";
  store.save([
    {
      id: "saved-shift-1",
      body: {
        ...fresh(baseDay, "shift"),
        title: "데이 근무",
        start: "07:00",
        end: "15:00",
      },
    },
  ]);

  // 1. WebAppFrame renders desktop portrait frame and /editor-preview route remains intact
  mockViewport = { width: 1200, height: 900 };
  const frameHtml = renderToStaticMarkup(
    React.createElement(
      WebAppFrame,
      null,
      React.createElement(rnMock.Text, null, "프레임 본문"),
    ),
  );
  assert.ok(frameHtml.includes("프레임 본문"));

  // Verify /editor-preview route component still renders cleanly
  const previewRouteHtml = renderToStaticMarkup(
    React.createElement(EditorPreviewScreen),
  );
  assert.ok(previewRouteHtml.includes("일정 만들기"));

  // 2. Mount redesigned Calendar with per-component hook fibers so conditional overlays (DayPanel, FAB menu, Editor) preserve isolated hook state
  function mountComposite(RootComponent, getProps) {
    const fibers = new Map();
    let pendingEffects = [];
    const origUseState = React.useState;
    const origUseMemo = React.useMemo;
    const origUseRef = React.useRef;
    const origUseCallback = React.useCallback;
    const origUseEffect = React.useEffect;
    let activeFiber = null;

    function getFiber(id) {
      if (!fibers.has(id)) {
        fibers.set(id, { states: [], refs: [], sIdx: 0, rIdx: 0 });
      }
      const f = fibers.get(id);
      f.sIdx = 0;
      f.rIdx = 0;
      return f;
    }

    function expandNode(node, pathId, seenIds) {
      if (node == null || typeof node === "boolean") return null;
      if (typeof node === "string" || typeof node === "number")
        return String(node);
      if (Array.isArray(node))
        return node
          .map((child, idx) => expandNode(child, `${pathId}.${idx}`, seenIds))
          .filter((v) => v !== null);
      if (typeof node.type === "function") {
        if (node.type.name === "HostComponent") {
          const kids = expandNode(node.props?.children, `${pathId}.h`, seenIds);
          return {
            host: true,
            props: node.props || {},
            children: Array.isArray(kids) ? kids : kids ? [kids] : [],
          };
        }
        const compKey = node.key != null ? String(node.key) : pathId;
        const fiberId = `${node.type.name || "Anon"}@${compKey}`;
        seenIds.add(fiberId);
        const prevFiber = activeFiber;
        activeFiber = getFiber(fiberId);
        try {
          const rendered = node.type(node.props || {});
          return expandNode(rendered, fiberId, seenIds);
        } finally {
          activeFiber = prevFiber;
        }
      }
      const kids = expandNode(node.props?.children, `${pathId}.f`, seenIds);
      return {
        host: false,
        props: node.props || {},
        children: Array.isArray(kids) ? kids : kids ? [kids] : [],
      };
    }

    function renderTree() {
      pendingEffects = [];
      const seenIds = new Set();
      React.useState = (init) => {
        const f = activeFiber;
        const idx = f.sIdx++;
        if (!(idx in f.states)) {
          f.states[idx] = typeof init === "function" ? init() : init;
        }
        const setter = (next) => {
          f.states[idx] =
            typeof next === "function" ? next(f.states[idx]) : next;
        };
        return [f.states[idx], setter];
      };
      React.useMemo = (fn) => fn();
      React.useRef = (init) => {
        const f = activeFiber;
        const idx = f.rIdx++;
        if (!(idx in f.refs)) f.refs[idx] = { current: init };
        return f.refs[idx];
      };
      React.useCallback = (fn) => fn;
      React.useEffect = (fn) => {
        pendingEffects.push(fn);
      };
      try {
        const out = expandNode(
          React.createElement(RootComponent, getProps()),
          "root",
          seenIds,
        );
        for (const id of [...fibers.keys()]) {
          if (!seenIds.has(id)) fibers.delete(id);
        }
        return out;
      } finally {
        React.useState = origUseState;
        React.useMemo = origUseMemo;
        React.useRef = origUseRef;
        React.useCallback = origUseCallback;
        React.useEffect = origUseEffect;
      }
    }

    function findAll(t, pred, out = []) {
      if (!t || typeof t === "string") return out;
      if (Array.isArray(t)) {
        for (const item of t) findAll(item, pred, out);
        return out;
      }
      if (pred(t)) out.push(t);
      for (const child of t.children || []) findAll(child, pred, out);
      return out;
    }

    function textOf(t) {
      if (!t) return "";
      if (typeof t === "string") return t;
      if (Array.isArray(t)) return t.map(textOf).join("");
      return (t.children || []).map(textOf).join("");
    }

    return { renderTree, findAll, textOf };
  }

  const cal = mountComposite(Calendar, () => ({ owner }));
  let tree = cal.renderTree();
  let text = cal.textOf(tree);

  // Header has hamburger filter button, YYYY.MM picker, settings gear, and NO old header combo
  assert.ok(
    cal.findAll(tree, (n) => n.props?.accessibilityLabel === "표시 필터 및 메뉴 열기")
      .length === 1,
  );
  assert.ok(
    cal.findAll(tree, (n) => n.props?.accessibilityLabel === "설정").length === 1,
  );
  assert.ok(
    cal.findAll(tree, (n) => n.props?.accessibilityLabel === "빠른 추가 열기")
      .length === 1,
  );

  // Tap target date cell -> opens DayPanel with lunar date and saved shift item
  const cell = cal.findAll(tree, (n) => n.props?.accessibilityLabel === baseDay)[0];
  assert.ok(cell, "date cell rendered in month grid");
  cell.props.onPress();

  tree = cal.renderTree();
  text = cal.textOf(tree);
  assert.ok(text.includes("음력"), "DayPanel displays Korean lunar date");
  assert.ok(text.includes("데이 근무"), "Month grid & DayPanel show event title");

  // Expand existing DayPanel row and tap '편집' -> opens NEW Editor in edit mode ('근무 수정')
  const shiftRow = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "나 데이 근무",
  )[0];
  assert.ok(shiftRow, "saved shift row present in DayPanel");
  shiftRow.props.onPress();
  tree = cal.renderTree();

  const editBtns = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "편집" && n.props?.onPress,
  );
  assert.equal(editBtns.length, 1);
  editBtns[0].props.onPress();

  tree = cal.renderTree();
  text = cal.textOf(tree);
  assert.ok(text.includes("근무 수정"), "DayPanel existing edit opens new Editor");
  assert.ok(text.includes("변경사항 저장"));

  // Web editor renders inside a Modal (focus entry/Tab trap/Escape via react-native-web)
  // wrapped by WebAppFrame so the centered narrow desktop frame is preserved.
  const editorModals = cal.findAll(
    tree,
    (n) =>
      n.host &&
      n.props?.presentationStyle === "fullScreen" &&
      typeof n.props?.onRequestClose === "function",
  );
  assert.equal(editorModals.length, 1, "web editor uses Modal");
  assert.equal(editorModals[0].props.animationType, "none");
  assert.equal(editorModals[0].props.accessibilityLabel, "기록 편집");
  assert.equal(
    cal.findAll(editorModals[0], (n) => n.props?.testID === "dayweave-app-frame")
      .length,
    1,
    "editor Modal content is wrapped by the desktop WebAppFrame",
  );
  assert.equal(
    cal.findAll(
      editorModals[0],
      (n) => n.props?.testID === "dayweave-editor-overlay",
    ).length,
    1,
  );
  // Escape (Modal onRequestClose) on a clean editor closes it without changes.
  editorModals[0].props.onRequestClose();
  tree = cal.renderTree();
  assert.equal(cal.textOf(tree).includes("근무 수정"), false);

  // Open FAB quick actions -> verify all 6 kinds -> click '일정' -> opens NEW Editor directly on selected day (baseDay)
  const fabTrigger = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "빠른 추가 열기",
  )[0];
  fabTrigger.props.onPress();
  tree = cal.renderTree();

  for (const label of [
    "일정",
    "근무",
    "하루 기록",
    "투두",
    "디데이",
    "근무코드 추가",
  ]) {
    assert.equal(
      cal.findAll(tree, (n) => n.props?.accessibilityLabel === label).length,
      1,
      `FAB menu exposes ${label}`,
    );
  }

  const eventAction = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "일정",
  )[0];
  eventAction.props.onPress();

  tree = cal.renderTree();
  text = cal.textOf(tree);
  assert.ok(text.includes("일정 만들기"), "FAB 일정 opens new Editor directly");
  assert.ok(
    text.includes("2026. 12. 17."),
    "New Editor defaults to selected calendar day",
  );

  // Enter title + preview-only place -> CTA switches to '미리보기로 반영' -> submits session preview without writing to store
  const titleInput = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "일정 제목",
  )[0];
  titleInput.props.onChangeText("연말 저녁 약속");
  tree = cal.renderTree();

  const placeInput = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "장소",
  )[0];
  placeInput.props.onChangeText("광화문");
  tree = cal.renderTree();

  const previewCta = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === "미리보기로 반영",
  )[0];
  assert.ok(previewCta);
  await previewCta.props.onPress();

  assert.equal(
    store.items().length,
    1,
    "Session preview does not write unsupported fields to SQLite store",
  );

  // Re-open DayPanel on baseDay -> preview appears with '미저장 미리보기' badge
  tree = cal.renderTree();
  assert.ok(
    cal.textOf(tree).includes("연말 저녁 약속"),
    "Session preview title appears on month grid",
  );
  const cellAgain = cal.findAll(
    tree,
    (n) => n.props?.accessibilityLabel === baseDay,
  )[0];
  cellAgain.props.onPress();
  tree = cal.renderTree();
  text = cal.textOf(tree);
  assert.ok(text.includes("미저장 미리보기"));
  assert.ok(text.includes("광화문"));
});

test("monthly appointment loader: polling shares slow same-key reads; view/peer/permission/unmount/write invalidate late results", async () => {
  const loader = createMonthAppointmentLoader();
  const applied = [];
  const apply = (r) => applied.push(r);
  const fetches = [];
  const fetchFor = (key) => () => {
    const d = createDeferred();
    fetches.push({ key, d });
    return d.promise;
  };
  const keyA = "owner:peer:2026-11-29:2027-01-09";
  const keyB = "owner:peer:2026-12-27:2027-02-06";
  const keyNewPeer = "owner:new-peer:2026-11-29:2027-01-09";

  // 1. A 10s poll during a slow same-key read reuses the in-flight request instead of invalidating it.
  const first = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  const poll = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  const poll2 = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  assert.equal(fetches.length, 1, "same-key polls are deduped");
  assert.equal(poll, first);
  assert.equal(poll2, first);
  const slowRows = [{ id: "slow", day: "2026-12-16", title: "점심" }];
  fetches[0].d.resolve({ data: slowRows });
  await Promise.all([first, poll, poll2]);
  assert.deepEqual(applied, [{ key: keyA, rows: slowRows, error: null }]);

  // After completion a later poll issues a fresh read.
  const again = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  assert.equal(fetches.length, 2);
  fetches[1].d.resolve({ data: [] });
  await again;
  assert.equal(applied.length, 2);

  // 2. Month/grid change: the earlier slow read resolving late is ignored.
  applied.length = 0;
  const stale = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  const next = loader.load({ key: keyB, fetch: fetchFor(keyB), apply });
  assert.equal(fetches.length, 4);
  fetches[3].d.resolve({ data: [{ id: "b", day: "2027-01-02", title: "B" }] });
  await next;
  fetches[2].d.resolve({ data: slowRows });
  await stale;
  assert.deepEqual(applied.map((r) => r.key), [keyB]);

  // 3. Peer change produces a new key: old-peer read resolving later never lands.
  applied.length = 0;
  const oldPeer = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  const newPeer = loader.load({ key: keyNewPeer, fetch: fetchFor(keyNewPeer), apply });
  fetches[4].d.resolve({ data: slowRows });
  await oldPeer;
  assert.equal(applied.length, 0, "old-peer response ignored even if it resolves first");
  fetches[5].d.resolve({ data: [] });
  await newPeer;
  assert.deepEqual(applied, [{ key: keyNewPeer, rows: [], error: null }]);

  // 4. Permission revoke / unlink / unmount call invalidate(): pending read is dropped.
  applied.length = 0;
  const revoked = loader.load({ key: keyNewPeer, fetch: fetchFor(keyNewPeer), apply });
  loader.invalidate();
  fetches[6].d.resolve({ data: slowRows });
  await revoked;
  assert.equal(applied.length, 0);
  const unmounted = loader.load({ key: keyNewPeer, fetch: fetchFor(keyNewPeer), apply });
  loader.invalidate();
  fetches[7].d.reject(new Error("late network failure"));
  await unmounted;
  assert.equal(applied.length, 0, "late rejection after unmount is ignored");

  // 5. A successful write forces a refresh: the pre-write slow read cannot overwrite the post-write list.
  const preWrite = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  const latest = [{ id: "new", day: "2026-12-20", title: "새 약속" }];
  const postWrite = loader.load({ key: keyA, fetch: fetchFor(keyA), apply, force: true });
  assert.equal(fetches.length, 10, "force bypasses same-key dedupe");
  fetches[9].d.resolve({ data: latest });
  await postWrite;
  fetches[8].d.resolve({ data: [] });
  await preWrite;
  assert.deepEqual(applied, [{ key: keyA, rows: latest, error: null }]);
  // A poll after the forced read reuses nothing stale and lands normally.
  const pollAfterWrite = loader.load({ key: keyA, fetch: fetchFor(keyA), apply });
  fetches[10].d.resolve({ data: null, error: { message: "boom" } });
  await pollAfterWrite;
  assert.deepEqual(applied.at(-1), { key: keyA, rows: [], error: { message: "boom" } });
});

test("web/native editor Modal Escape closes nested sheet first, then runs dirty-discard requestClose", () => {
  let closed = 0;
  const harness = mountInteractive(Editor, () => ({
    now: new Date(2026, 11, 17, 9, 0, 0),
    initialDraft: createEventDraft("2026-12-17", "나", new Date(2026, 11, 17, 9, 0, 0)),
    asModal: true,
    wrapModalContent: (node) =>
      React.createElement(WebAppFrame, null, node),
    close: () => {
      closed++;
    },
  }));
  const findModal = (tree) =>
    harness.findAll(
      tree,
      (n) => n.host && n.props?.presentationStyle === "fullScreen",
    )[0];
  const byLabel = (tree, label) =>
    harness.findAll(tree, (n) => n.props?.accessibilityLabel === label)[0];

  let tree = harness.renderTree();
  let modal = findModal(tree);
  assert.ok(modal, "Editor asModal renders a Modal");
  assert.equal(modal.props.animationType, "none", "web Modal appears without slide");
  assert.equal(modal.props.accessibilityLabel, "새 기록");
  assert.ok(
    harness.findAll(modal, (n) => n.props?.testID === "dayweave-app-frame").length,
    "WebAppFrame keeps the desktop frame inside the Modal",
  );

  // Nested date sheet open: Escape closes only the sheet.
  (byLabel(tree, "날짜 선택") ?? byLabel(tree, "시작 날짜 선택")).props.onPress();
  tree = harness.renderTree();
  assert.ok(byLabel(tree, "시트 닫기"), "date sheet open");
  findModal(tree).props.onRequestClose();
  tree = harness.renderTree();
  assert.equal(byLabel(tree, "시트 닫기"), undefined, "Escape closed nested sheet");
  assert.equal(closed, 0);

  // Dirty draft: Escape shows discard confirm instead of closing.
  byLabel(tree, "일정 제목").props.onChangeText("저녁 약속");
  tree = harness.renderTree();
  findModal(tree).props.onRequestClose();
  tree = harness.renderTree();
  assert.ok(byLabel(tree, "변경사항 폐기"), "discard confirm shown");
  assert.equal(closed, 0);
  // Escape again dismisses the discard sheet (nested first) and keeps the editor open.
  findModal(tree).props.onRequestClose();
  tree = harness.renderTree();
  assert.equal(byLabel(tree, "변경사항 폐기"), undefined);
  assert.equal(closed, 0);
  // Escape → discard → 저장 안 함 closes.
  findModal(tree).props.onRequestClose();
  tree = harness.renderTree();
  byLabel(tree, "변경사항 폐기").props.onPress();
  assert.equal(closed, 1);
});

test("clean editor Modal Escape closes immediately", () => {
  let closed = 0;
  const harness = mountInteractive(Editor, () => ({
    initialDraft: createEventDraft("2026-12-17", "나", new Date(2026, 11, 17, 9, 0, 0)),
    asModal: true,
    close: () => {
      closed++;
    },
  }));
  const tree = harness.renderTree();
  harness
    .findAll(tree, (n) => n.host && n.props?.presentationStyle === "fullScreen")[0]
    .props.onRequestClose();
  assert.equal(closed, 1);
});
