import { type ReactNode } from "react";
import {
  Alert,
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
import { SafeAreaView } from "react-native-safe-area-context";

export const c = {
  ink: "#1b1b2d",
  muted: "#52536f",
  subtle: "#787a96",
  accent: "#5663b8",
  accentSoft: "#eef0fb",
  line: "#bfc1cf",
  border: "#dfe1ec",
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
  우리: { color: "#4aa23f", text: "#26681e", bg: "#e9f4e8" },
} as const;

export type RoleKey = keyof typeof role;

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
        style={{
          flex: 1,
          width: "100%",
          minHeight: height || "100%",
          backgroundColor: c.paper,
          overflow: "hidden",
        }}
      >
        {children}
      </View>
    );
  }

  const verticalPad = 32;
  const horizontalPad = 32;
  const availH = Math.max(240, height - verticalPad);
  const availW = Math.max(MIN_FRAME_WIDTH, width - horizontalPad);

  // Fit 390:844 inside available desktop space, clamped to [320, 390] width.
  // When viewport height is short so availH * (390/844) < 320, clamp width to 320
  // and keep exact 390:844 frame height so the browser page scrolls vertically.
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

export const s = StyleSheet.create({
  page: {
    flex: 1,
    width: "100%",
    backgroundColor: c.paper,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 56,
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

export function Tag({ who, label }: { who: RoleKey; label?: string }) {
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
