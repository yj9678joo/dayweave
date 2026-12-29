import { type ReactNode, useEffect, useState } from "react";
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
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
