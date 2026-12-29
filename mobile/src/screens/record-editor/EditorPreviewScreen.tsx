import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { ymd } from "../../shared/domain";
import { Editor } from "./Editor";
import {
  createEventDraft,
  formatDraftScheduleSummary,
  type EditorSubmitResult,
} from "../../features/records/eventDraft";
import { c, type RoleKey } from "../../shared/ui";

export default function EditorPreviewScreen() {
  const params = useLocalSearchParams<{ day?: string; target?: string }>();
  const target: RoleKey =
    params.target === "상대" || params.target === "우리"
      ? params.target
      : "나";
  const day =
    typeof params.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.day)
      ? params.day
      : ymd(new Date());

  const [lastResult, setLastResult] = useState<EditorSubmitResult | null>(null);

  return (
    <View style={st.page}>
      {lastResult && (
        <View style={st.toast}>
          <Text style={st.toastTitle}>
            {lastResult.mode === "session-preview"
              ? "세션 미리보기로 반영됨 (영구 저장 안 됨)"
              : "일정 저장 확인됨"}
          </Text>
          <Text style={st.toastSub}>
            [{lastResult.draft.target}] {lastResult.draft.title} ·{" "}
            {formatDraftScheduleSummary(lastResult.draft)}
          </Text>
        </View>
      )}
      <Editor
        initialDraft={createEventDraft(day, target)}
        onSubmitDraft={(res) => setLastResult(res)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  toast: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: "#f6f7fb",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e2e5ef",
    gap: 2,
  },
  toastTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: c.ink,
  },
  toastSub: {
    fontSize: 12,
    color: c.muted,
  },
});
