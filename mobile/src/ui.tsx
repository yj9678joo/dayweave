import {
  Pressable,
  Text,
  TextInput,
  View,
  StyleSheet,
  type TextInputProps,
} from "react-native";
export const c = {
  ink: "#1e182f",
  muted: "#584f72",
  accent: "#5a4ac4",
  line: "#c0bdd0",
  paper: "#f9f9fb",
  pale: "#e4e3ed",
};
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
}: {
  text: string;
  onPress: () => void;
  chosen?: boolean;
  disabled?: boolean;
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
        backgroundColor: chosen ? c.accent : c.pale,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ fontWeight: "600", color: chosen ? "white" : c.ink }}>
        {text}
      </Text>
    </Pressable>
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
export function message(e: unknown) {
  return typeof e === "object" && e && "message" in e
    ? String(e.message)
    : String(e);
}
