import { useState } from "react";
import { Platform, Text, View, Switch } from "react-native";
import { type Entry } from "./domain";
import { Btn, Field, s } from "./ui";
export function Editor({
  initial,
  save,
  close,
}: {
  initial: Entry;
  save: (e: Entry) => void;
  close: () => void;
}) {
  const [e, set] = useState(initial);
  const change = (patch: Partial<Entry>) => set({ ...e, ...patch });
  const timed = ["event", "shift", "code"].includes(e.kind);
  return (
    <View style={s.card}>
      <Text style={s.sub}>기록 편집</Text>
      <View style={s.row}>
        {Object.entries({
          event: "일정",
          shift: "근무",
          todo: "투두",
          countdown: "디데이",
          journal: "하루 기록",
          code: "근무 코드",
        }).map(([kind, label]) => (
          <Btn
            key={kind}
            text={label}
            chosen={kind === e.kind}
            onPress={() =>
              change({
                kind: kind as Entry["kind"],
                start: "",
                end: "",
                repeat: "none",
                remind: false,
                visibility: "private",
              })
            }
          />
        ))}
      </View>
      {e.kind !== "code" && (
        <Field
          label="날짜"
          value={e.date}
          onChangeText={(date) => change({ date })}
        />
      )}
      {e.kind !== "journal" && (
        <Field
          label={e.kind === "code" ? "근무 코드 (예: N)" : "이름"}
          value={e.title}
          onChangeText={(title) => change({ title })}
        />
      )}
      {timed && (
        <>
          <Field
            label="시작 HH:MM · 종일은 비워 두세요"
            value={e.start}
            onChangeText={(start) => change({ start })}
          />
          <Field
            label="종료 HH:MM"
            value={e.end}
            onChangeText={(end) => change({ end })}
          />
        </>
      )}
      {e.kind === "journal" && (
        <>
          <Text>하루 기분</Text>
          <View style={s.row}>
            {["😊 좋음", "😐 보통", "😢 힘듦"].map((m) => (
              <Btn
                key={m}
                text={m}
                chosen={e.mood === m}
                onPress={() => change({ mood: m })}
              />
            ))}
          </View>
          <Text>근무 강도</Text>
          <View style={s.row}>
            {["🟢 가벼움", "🟡 보통", "🔴 바쁨"].map((i) => (
              <Btn
                key={i}
                text={i}
                chosen={e.intensity === i}
                onPress={() => change({ intensity: i })}
              />
            ))}
          </View>
        </>
      )}
      {["event", "shift"].includes(e.kind) && (
        <>
          <Text>반복</Text>
          <View style={s.row}>
            {Object.entries({
              none: "한 번",
              daily: "매일",
              weekly: "매주",
              monthly: "매월",
            }).map(([k, v]) => (
              <Btn
                key={k}
                text={v}
                chosen={e.repeat === k}
                onPress={() => change({ repeat: k as Entry["repeat"] })}
              />
            ))}
          </View>
          <Text>공개 범위</Text>
          <View style={s.row}>
            {Object.entries({
              private: "비공개",
              busy: "바쁨만",
              detail: "상세 공개",
            }).map(([k, v]) => (
              <Btn
                key={k}
                text={v}
                chosen={e.visibility === k}
                onPress={() => change({ visibility: k as Entry["visibility"] })}
              />
            ))}
          </View>
          <View style={s.row}>
            <Text>
              {Platform.OS === "ios" ? "시작 알림" : "시작 알림 (iOS 전용)"}
            </Text>
            <Switch
              disabled={Platform.OS !== "ios"}
              value={Platform.OS === "ios" && !!e.remind}
              onValueChange={(remind) => {
                if (Platform.OS === "ios") change({ remind });
              }}
            />
          </View>
        </>
      )}
      <View style={s.row}>
        <Btn
          text="저장"
          chosen
          onPress={() => {
            const record =
              e.kind === "journal" ? { ...e, title: "하루 기록" } : e;
            save(record);
          }}
        />
        <Btn text="취소" onPress={close} />
      </View>
    </View>
  );
}
