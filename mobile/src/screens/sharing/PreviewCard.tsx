import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  formatDraftScheduleSummary,
  pastelMeta,
  reminderLabel,
  repeatLabel,
  type SessionPreview,
} from "../../features/records/eventDraft";
import { Btn, Tag, c, role, s } from "../../shared/ui";

export function PreviewCard({
  preview,
  onEdit,
  onRemove,
}: {
  preview: SessionPreview;
  onEdit: (preview: SessionPreview) => void;
  onRemove: (previewId: string) => void;
}) {
  const { draft } = preview;
  const colorMeta = pastelMeta(draft.color);
  const accent = colorMeta.hex || role[draft.target].color;
  const surface = colorMeta.soft || "#fffdf7";

  const extras: string[] = [];
  if (draft.repeat !== "none") extras.push(`반복: ${repeatLabel(draft.repeat)}`);
  if (draft.reminder !== "none")
    extras.push(`알림: ${reminderLabel(draft.reminder)}`);
  if (colorMeta.value !== "none") extras.push(`색상: ${colorMeta.label}`);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`미저장 미리보기 ${draft.title} 편집`}
      onPress={() => onEdit(preview)}
      style={[
        s.card,
        st.card,
        {
          borderLeftWidth: 4,
          borderLeftColor: accent,
          backgroundColor: surface,
        },
      ]}
    >
      <View style={s.row}>
        <Tag who={draft.target} />
        <View style={st.badge}>
          <Text style={st.badgeText}>미저장 미리보기</Text>
        </View>
      </View>

      <Text style={s.sub}>{draft.title}</Text>
      <Text style={s.muted}>{formatDraftScheduleSummary(draft)}</Text>

      {extras.length > 0 && (
        <Text style={st.metaText}>{extras.join(" · ")}</Text>
      )}
      {!!draft.place.trim() && (
        <Text style={st.detailText}>장소 · {draft.place.trim()}</Text>
      )}
      {!!draft.description.trim() && (
        <Text style={st.detailText}>{draft.description.trim()}</Text>
      )}

      <View style={s.row}>
        <Btn text="편집" onPress={() => onEdit(preview)} />
        <Btn
          text="지우기"
          onPress={() => onRemove(preview.previewId)}
        />
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  card: {
    borderColor: "#ead8b1",
  },
  badge: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: "#fae5b8",
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#8a5308",
  },
  metaText: {
    fontSize: 12.5,
    fontWeight: "500",
    color: c.muted,
  },
  detailText: {
    fontSize: 13.5,
    color: c.ink,
    lineHeight: 19,
  },
});
