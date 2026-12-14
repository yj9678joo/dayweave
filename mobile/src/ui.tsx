import {
  Alert,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  StyleSheet,
  type AlertButton,
  type TextInputProps,
} from "react-native";
export const c = {
  ink: "#1b1b2d",
  muted: "#52536f",
  accent: "#5663b8",
  line: "#bfc1cf",
  paper: "#f9fafb",
  pale: "#e4e5ec",
};
export const role = {
  나: { color: "#77c0f8", bg: "#eff7fe" },
  상대: { color: "#eeae3f", bg: "#fdf5e8" },
  우리: { color: "#4aa23f", bg: "#e9f4e8" },
} as const;
export type RoleKey = keyof typeof role;
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: c.paper },
  content: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 80,
    gap: 12,
  },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 },
  heading: { fontSize: 26, fontWeight: "700", color: c.ink },
  sub: { fontSize: 17, fontWeight: "700", color: c.ink },
  muted: { color: c.muted, fontSize: 14 },
  card: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    padding: 13,
    gap: 9,
    backgroundColor: "#fff",
  },
});
export function Btn({
  text,
  onPress,
  chosen = false,
  disabled = false,
  color = c.accent,
}: {
  text: string;
  onPress: () => void;
  chosen?: boolean;
  disabled?: boolean;
  color?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 10,
        backgroundColor: chosen ? color : c.pale,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ fontWeight: "600", color: chosen ? "white" : c.ink }}>
        {text}
      </Text>
    </Pressable>
  );
}
export function Tag({ who }: { who: RoleKey }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingVertical: 2,
        paddingHorizontal: 8,
        borderRadius: 999,
        backgroundColor: role[who].bg,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "700", color: role[who].color }}>
        {who}
      </Text>
    </View>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#707d7d"
        style={{
          borderWidth: 1,
          borderColor: c.line,
          padding: 10,
          borderRadius: 8,
          color: c.ink,
        }}
        {...props}
      />
    </View>
  );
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
