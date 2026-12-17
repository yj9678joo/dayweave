import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  StyleSheet,
  useWindowDimensions,
  type AlertButton,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

export const c = {
  ink: "#1b1b2d",
  muted: "#52536f",
  subtle: "#787a96",
  adjacent: "#a5a8be",
  accent: "#5663b8",
  accentSoft: "#eef0fb",
  selectedCircle: "#e4e6ef",
  line: "#bfc1cf",
  border: "#dfe1ec",
  hairline: "#eceef4",
  paper: "#f9fafb",
  surface: "#ffffff",
  pale: "#e4e5ec",
  backdrop: "#e9ebf3",
  danger: "#b9384f",
  dangerSoft: "#fdf0f2",
};

export const role = {
  나: { color: "#77c0f8", text: "#155e96", bg: "#eff7fe" },
  상대: { color: "#eeae3f", text: "#8f5b07", bg: "#fdf5e8" },
  너: { color: "#eeae3f", text: "#8f5b07", bg: "#fdf5e8" },
  우리: { color: "#4aa23f", text: "#26681e", bg: "#e9f4e8" },
} as const;

export type RoleKey = "나" | "상대" | "우리";
export type RoleBadgeKey = keyof typeof role;

const FRAME_RATIO = 390 / 844;
const MOBILE_BREAKPOINT = 520;
const MIN_FRAME_WIDTH = 320;
const BASE_WIDTH = 390;

export function WebAppFrame({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== "web") return <>{children}</>;

  const isMobileViewport = width <= MOBILE_BREAKPOINT;
  if (isMobileViewport) {
    return (
      <View
        style={
          {
            flex: 1,
            width: "100%",
            height: height || "100vh",
            minHeight: height || "100vh",
            backgroundColor: c.paper,
            overflow: "hidden",
          } as unknown as ViewStyle
        }
      >
        {children}
      </View>
    );
  }

  const verticalPad = 32;
  const horizontalPad = 32;
  const availH = Math.max(240, height - verticalPad);
  const availW = Math.max(MIN_FRAME_WIDTH, width - horizontalPad);

  const targetW = Math.min(
    BASE_WIDTH,
    availW,
    Math.max(MIN_FRAME_WIDTH, Math.round(availH * FRAME_RATIO)),
  );
  const targetH = Math.round(targetW / FRAME_RATIO);
  const needsPageScroll = targetH + verticalPad > height;

  return (
    <View
      style={
        {
          flex: 1,
          width: "100%",
          minHeight: "100vh",
          backgroundColor: c.backdrop,
          overflowX: "hidden",
          overflowY: needsPageScroll ? "auto" : "hidden",
          alignItems: "center",
          justifyContent: needsPageScroll ? "flex-start" : "center",
          paddingVertical: 16,
          paddingHorizontal: 16,
        } as unknown as ViewStyle
      }
    >
      <View
        testID="dayweave-app-frame"
        style={
          {
            width: targetW,
            height: targetH,
            maxWidth: "100%",
            backgroundColor: c.paper,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: "#cfd3e3",
            overflow: "hidden",
            position: "relative",
            boxShadow: "0 18px 48px rgba(27, 27, 45, 0.12)",
          } as unknown as ViewStyle
        }
      >
        {children}
      </View>
    </View>
  );
}

export function Page({ children }: { children: ReactNode }) {
  if (Platform.OS === "web") {
    return <View style={s.page}>{children}</View>;
  }
  return <SafeAreaView style={s.page}>{children}</SafeAreaView>;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  suspendEscape = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  suspendEscape?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [sheetState] = useState(() => {
    const value = new Animated.Value(0);
    return {
      value,
      translateY: value.interpolate({
        inputRange: [0, 1],
        outputRange: [260, 0],
      }),
    };
  });

  useEffect(() => {
    if (!open) {
      sheetState.value.setValue(0);
      return;
    }
    Animated.timing(sheetState.value, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [open, sheetState]);

  useEffect(() => {
    if (
      !open ||
      suspendEscape ||
      Platform.OS !== "web" ||
      typeof window === "undefined"
    )
      return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, suspendEscape, onClose]);

  if (!open) return null;

  const content = (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          justifyContent: "flex-end",
          zIndex: 40,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="시트 배경 닫기"
        onPress={onClose}
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: "rgba(27, 27, 45, 0.34)" },
        ]}
      />
      <Animated.View
        style={{
          maxHeight: "82%",
          backgroundColor: c.paper,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderTopWidth: 1,
          borderColor: c.border,
          paddingBottom: Math.max(insets.bottom, 12),
          transform: [{ translateY: sheetState.translateY }],
          overflow: "hidden",
        }}
      >
        <View
          style={{
            alignItems: "center",
            paddingTop: 8,
            paddingBottom: 4,
            backgroundColor: c.surface,
          }}
        >
          <View
            style={{
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: c.line,
            }}
          />
        </View>
        <View
          style={[
            s.rowBetween,
            {
              paddingHorizontal: 16,
              paddingTop: 6,
              paddingBottom: 12,
              backgroundColor: c.surface,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
            },
          ]}
        >
          <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <Text style={s.title}>{title}</Text>
            {!!subtitle && (
              <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
                {subtitle}
              </Text>
            )}
          </View>
          <Btn
            compact
            tone="outline"
            text="닫기"
            accessibilityLabel="시트 닫기"
            onPress={onClose}
          />
        </View>
        {children}
      </Animated.View>
    </View>
  );

  if (Platform.OS === "ios") {
    return (
      <KeyboardAvoidingView
        behavior="padding"
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
      >
        {content}
      </KeyboardAvoidingView>
    );
  }
  return content;
}

/**
 * LateralDrawer: Left-edge anchored full-height drawer sliding horizontally in/out,
 * width fixed to exactly 80% of the app viewport (including desktop portrait frame).
 */
export function LateralDrawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [viewportW, setViewportW] = useState(() =>
    Platform.OS === "web" && windowWidth > MOBILE_BREAKPOINT
      ? BASE_WIDTH
      : Math.max(MIN_FRAME_WIDTH, windowWidth || BASE_WIDTH),
  );
  const [hidden, setHidden] = useState(!open);
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));

  useEffect(() => {
    if (open) {
      Animated.timing(progress, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== "web",
      }).start(({ finished }) => {
        if (finished) setHidden(false);
      });
    } else {
      Animated.timing(progress, {
        toValue: 0,
        duration: 170,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: Platform.OS !== "web",
      }).start(({ finished }) => {
        if (finished) setHidden(true);
      });
    }
  }, [open, progress]);

  useEffect(() => {
    if (!open || Platform.OS !== "web" || typeof window === "undefined") return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const visible = open || !hidden;
  if (!visible) return null;

  const drawerPx = Math.ceil(viewportW * 0.8);
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-drawerPx, 0],
  });

  return (
    <View
      pointerEvents={open ? "auto" : "none"}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - viewportW) > 1) {
          setViewportW(w);
        }
      }}
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 46,
          overflow: "hidden",
        },
      ]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: "rgba(27, 27, 45, 0.22)",
            opacity: progress,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="메뉴 바깥 닫기"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View
        style={
          {
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: "80%",
            height: "100%",
            backgroundColor: c.surface,
            borderRightWidth: 1,
            borderRightColor: c.border,
            paddingTop: Math.max(insets.top, 14) + 8,
            paddingBottom: Math.max(insets.bottom, 14),
            paddingHorizontal: 8,
            overflow: "hidden",
            transform: [{ translateX }],
            ...(Platform.OS === "web"
              ? { boxShadow: "8px 0 24px rgba(27, 27, 45, 0.10)" }
              : {
                  shadowColor: "#1b1b2d",
                  shadowOffset: { width: 4, height: 0 },
                  shadowOpacity: 0.1,
                  shadowRadius: 10,
                  elevation: 10,
                }),
          } as unknown as ViewStyle
        }
      >
        {children}
      </Animated.View>
    </View>
  );
}

/**
 * DayPanel: ~50% bottom sheet with full-app outside press-catcher that dismisses
 * without clicking through to underlying dates. Supports drag expand (~84%) / dismiss.
 */
export function DayPanel({
  open,
  expanded,
  onToggleExpand,
  onClose,
  suspendEscape = false,
  headerLeft,
  children,
}: {
  open: boolean;
  expanded: boolean;
  onToggleExpand: (next: boolean) => void;
  onClose: () => void;
  suspendEscape?: boolean;
  headerLeft: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [dragState] = useState(() => {
    const enter = new Animated.Value(0);
    const dragY = new Animated.Value(0);
    return {
      enter,
      dragY,
      slideY: enter.interpolate({
        inputRange: [0, 1],
        outputRange: [320, 0],
      }),
    };
  });

  useEffect(() => {
    if (!open) {
      dragState.enter.setValue(0);
      dragState.dragY.setValue(0);
      return;
    }
    dragState.dragY.setValue(0);
    Animated.timing(dragState.enter, {
      toValue: 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [open, dragState]);

  useEffect(() => {
    if (
      !open ||
      suspendEscape ||
      Platform.OS !== "web" ||
      typeof window === "undefined"
    )
      return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, suspendEscape, onClose]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) {
            dragState.dragY.setValue(g.dy);
          } else {
            dragState.dragY.setValue(g.dy * 0.25);
          }
        },
        onPanResponderRelease: (_, g) => {
          const dy = g.dy;
          const vy = g.vy;
          Animated.spring(dragState.dragY, {
            toValue: 0,
            useNativeDriver: Platform.OS !== "web",
            bounciness: 0,
          }).start();
          if (dy < -36 || vy < -0.5) {
            onToggleExpand(true);
          } else if (dy > 52 || vy > 0.65) {
            if (expanded) {
              onToggleExpand(false);
            } else {
              onClose();
            }
          }
        },
        onPanResponderTerminate: () => {
          dragState.dragY.setValue(0);
        },
      }),
    [dragState, expanded, onToggleExpand, onClose],
  );

  if (!open) return null;

  const sheetLayer = (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          justifyContent: "flex-end",
          zIndex: 30,
        },
      ]}
    >
      {/* Full-app outside press-catcher: dismisses sheet only, blocks underlying dates/controls */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="일정 시트 바깥 닫기"
        onPress={onClose}
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: "rgba(27, 27, 45, 0.12)" },
        ]}
      />
      <Animated.View
        accessibilityViewIsModal
        style={
          {
            width: "100%",
            height: expanded ? "84%" : "50%",
            backgroundColor: c.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            borderTopWidth: 1,
            borderColor: c.border,
            paddingBottom: Math.max(insets.bottom, 8),
            overflow: "hidden",
            transform: [
              { translateY: dragState.slideY },
              { translateY: dragState.dragY },
            ],
            ...(Platform.OS === "web"
              ? { boxShadow: "0 -10px 28px rgba(27, 27, 45, 0.12)" }
              : {
                  shadowColor: "#1b1b2d",
                  shadowOffset: { width: 0, height: -4 },
                  shadowOpacity: 0.08,
                  shadowRadius: 12,
                  elevation: 10,
                }),
          } as unknown as ViewStyle
        }
      >
        <View
          {...responder.panHandlers}
          style={{
            backgroundColor: c.surface,
            borderBottomWidth: 1,
            borderBottomColor: c.hairline,
            paddingTop: 7,
            paddingBottom: 9,
            paddingHorizontal: 16,
            gap: 4,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              expanded ? "시트 절반 크기로 줄이기" : "시트 크게 펼치기"
            }
            onPress={() => onToggleExpand(!expanded)}
            style={{
              alignItems: "center",
              paddingVertical: 2,
            }}
          >
            <View
              style={{
                width: 34,
                height: 3.5,
                borderRadius: 2,
                backgroundColor: "#d1d4e2",
              }}
            />
          </Pressable>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>{headerLeft}</View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="일정 패널 닫기"
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => ({
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.5 : 0.78,
              })}
            >
              <Text
                style={{
                  fontSize: 16,
                  lineHeight: 18,
                  fontWeight: "500",
                  color: c.subtle,
                }}
              >
                ×
              </Text>
            </Pressable>
          </View>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
      </Animated.View>
    </View>
  );

  if (Platform.OS === "ios") {
    return (
      <KeyboardAvoidingView
        behavior="padding"
        style={StyleSheet.absoluteFill}
      >
        {sheetLayer}
      </KeyboardAvoidingView>
    );
  }
  return sheetLayer;
}

const PICKER_YEARS = Array.from({ length: 150 }, (_, i) => 1950 + i);
const PICKER_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const WHEEL_ITEM_H = 38;
const WHEEL_VISIBLE_ROWS = 5;
const WHEEL_PAD_H = ((WHEEL_VISIBLE_ROWS - 1) / 2) * WHEEL_ITEM_H;

function WheelColumn({
  values,
  selectedValue,
  formatItem,
  unitLabel,
  prevLabel,
  nextLabel,
  onSelect,
}: {
  values: readonly number[];
  selectedValue: number;
  formatItem: (v: number) => string;
  unitLabel: string;
  prevLabel: string;
  nextLabel: string;
  onSelect: (v: number) => void;
}) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const programmaticUntil = useRef(0);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedIndex = Math.max(0, values.indexOf(selectedValue));

  const scrollToIndex = useCallback((idx: number, animated: boolean) => {
    const clamped = Math.max(0, Math.min(values.length - 1, idx));
    programmaticUntil.current = Date.now() + (animated ? 280 : 100);
    scrollRef.current?.scrollTo({
      y: clamped * WHEEL_ITEM_H,
      animated,
    });
  }, [values.length]);

  const mountedRef = useRef(false);
  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    const id = setTimeout(() => {
      scrollToIndex(selectedIndex, false);
    }, 0);
    return () => clearTimeout(id);
  }, [scrollToIndex, selectedIndex]);

  useEffect(() => {
    return () => {
      if (snapTimer.current) clearTimeout(snapTimer.current);
    };
  }, []);

  const chooseIndex = (idx: number, animated = true) => {
    const clamped = Math.max(0, Math.min(values.length - 1, idx));
    const nextVal = values[clamped];
    if (nextVal !== selectedValue) {
      onSelect(nextVal);
    }
    scrollToIndex(clamped, animated);
  };

  return (
    <View
      style={{
        flex: 1,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 12,
        overflow: "hidden",
        backgroundColor: c.paper,
      }}
    >
      <View
        style={[
          s.rowBetween,
          {
            paddingHorizontal: 8,
            paddingVertical: 5,
            borderBottomWidth: 1,
            borderBottomColor: c.hairline,
            backgroundColor: c.surface,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={prevLabel}
          disabled={selectedIndex <= 0}
          onPress={() => chooseIndex(selectedIndex - 1)}
          style={{
            paddingHorizontal: 7,
            paddingVertical: 2,
            opacity: selectedIndex <= 0 ? 0.35 : 1,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: c.muted }}>
            −
          </Text>
        </Pressable>
        <Text
          style={{
            fontSize: 12,
            fontWeight: "700",
            color: c.ink,
            fontVariant: ["tabular-nums"],
          }}
        >
          {unitLabel}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={nextLabel}
          disabled={selectedIndex >= values.length - 1}
          onPress={() => chooseIndex(selectedIndex + 1)}
          style={{
            paddingHorizontal: 7,
            paddingVertical: 2,
            opacity: selectedIndex >= values.length - 1 ? 0.35 : 1,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: c.muted }}>
            +
          </Text>
        </Pressable>
      </View>

      <View
        style={{
          height: WHEEL_ITEM_H * WHEEL_VISIBLE_ROWS,
          position: "relative",
        }}
      >
        {/* 중앙 스냅 강조 레일 */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 6,
            right: 6,
            top: WHEEL_PAD_H,
            height: WHEEL_ITEM_H,
            borderRadius: 9,
            backgroundColor: c.accentSoft,
            borderWidth: 1,
            borderColor: "#d6daf4",
          }}
        />
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          snapToInterval={WHEEL_ITEM_H}
          decelerationRate="fast"
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingVertical: WHEEL_PAD_H,
          }}
          onScroll={(e) => {
            if (Date.now() < programmaticUntil.current) return;
            const y = e.nativeEvent.contentOffset.y;
            const idx = Math.max(
              0,
              Math.min(values.length - 1, Math.round(y / WHEEL_ITEM_H)),
            );
            const candidate = values[idx];
            if (candidate !== undefined && candidate !== selectedValue) {
              onSelect(candidate);
            }
            if (Platform.OS === "web") {
              if (snapTimer.current) clearTimeout(snapTimer.current);
              snapTimer.current = setTimeout(() => {
                if (Date.now() < programmaticUntil.current) return;
                scrollToIndex(idx, true);
              }, 130);
            }
          }}
          onMomentumScrollEnd={(e) => {
            if (Date.now() < programmaticUntil.current) return;
            const idx = Math.max(
              0,
              Math.min(
                values.length - 1,
                Math.round(e.nativeEvent.contentOffset.y / WHEEL_ITEM_H),
              ),
            );
            const candidate = values[idx];
            if (candidate !== undefined && candidate !== selectedValue) {
              onSelect(candidate);
            }
          }}
        >
          {values.map((val, idx) => {
            const selected = val === selectedValue;
            return (
              <Pressable
                key={val}
                accessibilityRole="button"
                accessibilityLabel={formatItem(val)}
                accessibilityState={{ selected }}
                onPress={() => chooseIndex(idx)}
                style={{
                  height: WHEEL_ITEM_H,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: selected ? 16 : 14,
                    fontWeight: selected ? "700" : "500",
                    color: selected ? c.accent : c.muted,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatItem(val)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

export function YearMonthPickerModal({
  open,
  year,
  month,
  currentYear,
  currentMonth,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  year: number;
  month: number;
  currentYear: number;
  currentMonth: number;
  onCancel: () => void;
  onConfirm: (nextYear: number, nextMonth: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const [draftYear, setDraftYear] = useState(year);
  const [draftMonth, setDraftMonth] = useState(month);
  const [jumpSeq, setJumpSeq] = useState(0);
  const [sheetAnim] = useState(() => {
    const value = new Animated.Value(0);
    return {
      value,
      translateY: value.interpolate({
        inputRange: [0, 1],
        outputRange: [280, 0],
      }),
    };
  });

  useEffect(() => {
    if (!open) {
      sheetAnim.value.setValue(0);
      return;
    }
    Animated.timing(sheetAnim.value, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [open, sheetAnim]);

  useEffect(() => {
    if (!open || Platform.OS !== "web" || typeof window === "undefined") return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 55,
          justifyContent: "flex-end",
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="연월 선택 닫기"
        onPress={onCancel}
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: "rgba(27, 27, 45, 0.34)" },
        ]}
      />
      <Animated.View
        style={{
          width: "100%",
          backgroundColor: c.surface,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderTopWidth: 1,
          borderColor: c.border,
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 14),
          gap: 12,
          transform: [{ translateY: sheetAnim.translateY }],
          overflow: "hidden",
        }}
      >
        <View style={{ alignItems: "center", paddingBottom: 2 }}>
          <View
            style={{
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: c.line,
            }}
          />
        </View>
        <View style={s.rowBetween}>
          <Text style={s.sub}>연도 · 월 이동</Text>
          <Btn
            compact
            tone="outline"
            text="이번 달"
            onPress={() => {
              setDraftYear(currentYear);
              setDraftMonth(currentMonth);
              setJumpSeq((n) => n + 1);
            }}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <WheelColumn
            key={"year-" + jumpSeq}
            values={PICKER_YEARS}
            selectedValue={draftYear}
            formatItem={(y) => `${y}년`}
            unitLabel={`${draftYear}년`}
            prevLabel="이전 연도"
            nextLabel="다음 연도"
            onSelect={setDraftYear}
          />
          <WheelColumn
            key={"month-" + jumpSeq}
            values={PICKER_MONTHS}
            selectedValue={draftMonth}
            formatItem={(m) => `${m}월`}
            unitLabel={`${draftMonth}월`}
            prevLabel="이전 월 선택"
            nextLabel="다음 월 선택"
            onSelect={setDraftMonth}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn full tone="outline" text="취소" onPress={onCancel} />
          <Btn
            full
            chosen
            text="이동"
            onPress={() => onConfirm(draftYear, draftMonth)}
          />
        </View>
      </Animated.View>
    </View>
  );
}

export const s = StyleSheet.create({
  page: {
    flex: 1,
    width: "100%",
    backgroundColor: c.paper,
    position: "relative",
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 92,
    gap: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heading: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
    letterSpacing: -0.4,
    color: c.ink,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    letterSpacing: -0.3,
    color: c.ink,
  },
  sub: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: c.ink,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: c.ink,
  },
  muted: {
    color: c.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  caption: {
    color: c.subtle,
    fontSize: 12,
    lineHeight: 16,
  },
  card: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    padding: 14,
    gap: 12,
    backgroundColor: c.surface,
  },
  section: {
    backgroundColor: c.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  group: {
    gap: 6,
  },
  groupLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: c.muted,
  },
  divider: {
    height: 1,
    backgroundColor: c.border,
  },
  emptyBox: {
    paddingVertical: 18,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    gap: 6,
  },
  noticeBox: {
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 11,
    backgroundColor: c.accentSoft,
    gap: 4,
  },
  errorBox: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: c.dangerSoft,
    borderWidth: 1,
    borderColor: "#f2c6ce",
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    color: c.danger,
    fontWeight: "600",
  },
});

export function Btn({
  text,
  onPress,
  chosen = false,
  disabled = false,
  color = c.accent,
  tone = "default",
  compact = false,
  full = false,
  accessibilityLabel,
  style,
}: {
  text: string;
  onPress: () => void;
  chosen?: boolean;
  disabled?: boolean;
  color?: string;
  tone?: "default" | "ghost" | "danger" | "outline";
  compact?: boolean;
  full?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  let bg = chosen ? color : c.pale;
  let fg = chosen ? "#ffffff" : c.ink;
  let borderColor = "transparent";
  let borderWidth = 0;

  if (!chosen) {
    if (tone === "ghost") {
      bg = "transparent";
      fg = c.muted;
    } else if (tone === "outline") {
      bg = c.surface;
      fg = c.ink;
      borderColor = c.border;
      borderWidth = 1;
    } else if (tone === "danger") {
      bg = c.dangerSoft;
      fg = c.danger;
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? text}
      accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          paddingVertical: compact ? 6 : 9,
          paddingHorizontal: compact ? 10 : 13,
          borderRadius: compact ? 8 : 10,
          backgroundColor: bg,
          borderWidth,
          borderColor,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.42 : pressed ? 0.82 : 1,
          ...(full ? { flex: 1 } : null),
        },
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={{
          fontSize: compact ? 13 : 14,
          fontWeight: chosen ? "700" : "600",
          color: fg,
        }}
      >
        {text}
      </Text>
    </Pressable>
  );
}

export function Tag({ who, label }: { who: RoleBadgeKey; label?: string }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingVertical: 2,
        paddingHorizontal: 8,
        borderRadius: 999,
        backgroundColor: role[who].bg,
      }}
    >
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: role[who].color,
        }}
      />
      <Text
        style={{
          fontSize: 12,
          fontWeight: "700",
          color: role[who].text,
        }}
      >
        {label ?? who}
      </Text>
    </View>
  );
}

export function Field({
  label,
  hint,
  containerStyle,
  style,
  ...props
}: TextInputProps & {
  label: string;
  hint?: string;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap: 5 }, containerStyle]}>
      <View style={s.rowBetween}>
        <Text style={s.groupLabel}>{label}</Text>
        {!!hint && <Text style={s.caption}>{hint}</Text>}
      </View>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#8588a2"
        style={[
          {
            borderWidth: 1,
            borderColor: c.line,
            backgroundColor: c.surface,
            paddingVertical: 9,
            paddingHorizontal: 11,
            borderRadius: 9,
            fontSize: 15,
            color: c.ink,
            minWidth: 0,
          },
          style,
        ]}
        {...props}
      />
    </View>
  );
}

export function formatKoreanDay(ymdStr: string) {
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  const dt = new Date(ymdStr + "T12:00:00");
  if (Number.isNaN(dt.getTime())) return ymdStr;
  return `${dt.getMonth() + 1}월 ${dt.getDate()}일 (${names[dt.getDay()]})`;
}

export function alert(
  title: string,
  detail?: string,
  buttons?: AlertButton[],
) {
  if (Platform.OS !== "web") {
    Alert.alert(title, detail, buttons);
    return;
  }
  const body = [title, detail].filter(Boolean).join("\n\n");
  if (!buttons || buttons.length <= 1) {
    window.alert(body);
    buttons?.[0]?.onPress?.();
    return;
  }
  if (buttons.length === 2) {
    const [cancel, confirm] = buttons;
    if (window.confirm(body)) confirm.onPress?.();
    else cancel.onPress?.();
    return;
  }
  const [cancel, ...actions] = buttons;
  for (const action of actions) {
    if (window.confirm(body + "\n\n[" + (action.text ?? "확인") + "]")) {
      action.onPress?.();
      return;
    }
  }
  cancel.onPress?.();
}

export function message(e: unknown) {
  return typeof e === "object" && e && "message" in e
    ? String(e.message)
    : String(e);
}
