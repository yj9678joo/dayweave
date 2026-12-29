import { Text, View } from "react-native";
import { KIND_LABEL, REPEAT_LABEL, VISIBILITY_LABEL } from "../../features/records/eventDraft";
import type { Conflict } from "../../features/sync/store";
import type { Entry } from "../../shared/domain";
import { Btn, c, s } from "../../shared/ui";

function describeEntry(e: Entry | null) {
  if (!e) return "삭제됨";
  const parts: string[] = [];
  if (e.kind !== "code") parts.push(e.date);
  parts.push(KIND_LABEL[e.kind]);
  if (e.kind === "journal") {
    parts.push(
      [e.mood || "기분 미선택", e.intensity || "강도 미선택"].join(" · "),
    );
  } else {
    parts.push(e.title);
  }
  if (e.kind === "event" || e.kind === "shift" || e.kind === "code") {
    parts.push(
      e.start
        ? `${e.start}–${e.end < e.start ? "다음 날 " : ""}${e.end}`
        : "종일",
    );
  }
  if (e.kind === "event" || e.kind === "shift") {
    parts.push(REPEAT_LABEL[e.repeat] || "한 번");
    parts.push(VISIBILITY_LABEL[e.visibility]);
    parts.push(e.remind ? "알림 켜짐" : "알림 꺼짐");
  }
  if (e.kind === "shift") {
    parts.push(e.imported ? "근무표 등록" : "직접 입력");
  }
  if (e.kind === "todo") {
    parts.push(e.done ? "완료" : "미완료");
  }
  return parts.join(" · ");
}

export function ConflictCard({
  conflict,
  onResolve,
}: {
  conflict: Conflict;
  onResolve: (keepLocal: boolean) => void;
}) {
  return (
    <View
      style={[
        s.card,
        { borderColor: c.danger, backgroundColor: c.dangerSoft },
      ]}
    >
      <Text style={[s.sub, { color: c.danger }]}>
        다른 기기의 변경과 겹쳤어요
      </Text>
      {[true, false].map((m) => (
        <View
          key={String(m)}
          style={{
            padding: 10,
            borderRadius: 10,
            backgroundColor: c.surface,
            gap: 8,
          }}
        >
          <Text style={s.body}>
            {describeEntry(m ? conflict.local : conflict.remote)}
          </Text>
          <Btn
            compact
            chosen={m}
            tone={m ? "default" : "outline"}
            text={m ? "내 변경 유지" : "서버 변경 유지"}
            onPress={() => onResolve(m)}
          />
        </View>
      ))}
    </View>
  );
}
