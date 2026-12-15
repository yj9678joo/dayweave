import { useState } from "react";
import { Platform, Switch, Text, View } from "react-native";
import { validate, type Entry, type Kind } from "./domain";
import { Btn, Field, Tag, c, formatKoreanDay, message, s } from "./ui";

const KIND_ROWS: { kind: Kind; label: string }[][] = [
  [
    { kind: "event", label: "일정" },
    { kind: "shift", label: "근무" },
    { kind: "todo", label: "투두" },
  ],
  [
    { kind: "countdown", label: "디데이" },
    { kind: "journal", label: "하루 기록" },
    { kind: "code", label: "근무 코드" },
  ],
];

const KIND_LABEL: Record<Kind, string> = {
  event: "일정",
  shift: "근무",
  todo: "투두",
  countdown: "디데이",
  journal: "하루 기록",
  code: "근무 코드",
};

const KIND_GUIDE: Record<Kind, string> = {
  event: "약속이나 개인 일정을 기록하고 상대 공개 범위를 정해요.",
  shift: "교대 근무 시간과 반복·공개 범위를 함께 기록해요.",
  todo: "선택한 날에 마칠 할 일을 간단히 남겨요.",
  countdown: "기준일까지 남은 날과 지난 날(D-DAY)을 자동 계산해요.",
  journal: "하루 기분과 근무 강도를 한 번에 기록해요.",
  code: "월간 근무표에 반복해서 쓸 코드와 근무 시간을 등록해요.",
};

const TITLE_PLACEHOLDER: Record<Exclude<Kind, "journal">, string> = {
  event: "예: 치과 예약, 저녁 약속",
  shift: "예: 주간 근무, 당직",
  todo: "예: 근무표 제출하기",
  countdown: "예: 여름 휴가, 자격 시험",
  code: "예: D, E, N, OFF",
};

const VISIBILITY_CAPTION: Record<Entry["visibility"], string> = {
  private: "나만 볼 수 있어요",
  busy: "상대에게 시간과 '바쁨'만 표시돼요",
  detail: "상대에게 제목과 시간이 함께 공개돼요",
};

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
  const [err, setErr] = useState("");
  const isEditing = Boolean(initial.title || initial.mood || initial.intensity);

  const change = (patch: Partial<Entry>) => {
    if (err) setErr("");
    set((prev) => ({ ...prev, ...patch }));
  };

  const timed = e.kind === "event" || e.kind === "shift" || e.kind === "code";
  const schedulable = e.kind === "event" || e.kind === "shift";
  const overnight = Boolean(e.start && e.end && e.end < e.start);
  const validDatePreview = /^\d{4}-\d{2}-\d{2}$/.test(e.date)
    ? formatKoreanDay(e.date)
    : "YYYY-MM-DD";

  function submit() {
    const record = e.kind === "journal" ? { ...e, title: "하루 기록" } : e;
    try {
      validate(record);
      setErr("");
    } catch (problem) {
      setErr(message(problem));
      return;
    }
    save(record);
  }

  return (
    <View style={{ gap: 12 }}>
      {/* 상단 편집 맥락 헤더 */}
      <View style={{ gap: 4 }}>
        <View style={s.rowBetween}>
          <Tag who="나" label={isEditing ? "기록 수정" : "새 기록"} />
          <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
            {e.kind === "code" ? "근무 코드 사전" : e.date}
          </Text>
        </View>
        <Text style={s.title}>
          {isEditing
            ? `${KIND_LABEL[e.kind]} 수정`
            : `${KIND_LABEL[e.kind]} 작성`}
        </Text>
        <Text style={s.muted}>{KIND_GUIDE[e.kind]}</Text>
      </View>

      {/* 1. 기록 종류 선택 (3x2 균등 그리드 - 360px 최적화) */}
      <View style={[s.section, { padding: 12, gap: 8 }]}>
        <Text style={s.groupLabel}>기록 종류</Text>
        {KIND_ROWS.map((row, rowIdx) => (
          <View key={rowIdx} style={{ flexDirection: "row", gap: 6 }}>
            {row.map(({ kind, label }) => (
              <Btn
                key={kind}
                full
                compact
                text={label}
                chosen={kind === e.kind}
                tone={kind === e.kind ? "default" : "outline"}
                onPress={() =>
                  change({
                    kind,
                    endDate: undefined,
                    location: undefined,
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
        ))}
      </View>

      {/* 2. 필수 입력 그룹 (날짜 · 이름/코드 · 시간 또는 하루 상태) */}
      <View style={[s.section, { padding: 14, gap: 12 }]}>
        <View style={s.rowBetween}>
          <Text style={s.sub}>기본 정보</Text>
          <Text style={s.caption}>
            {e.kind === "journal" ? "날짜와 오늘 상태" : "필수 입력"}
          </Text>
        </View>

        {e.kind !== "code" && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Field
              containerStyle={{ flex: 1 }}
              label="날짜"
              hint={validDatePreview}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              autoCorrect={false}
              value={e.date}
              onChangeText={(date) => change({ date })}
            />
            {e.kind === "event" && e.repeat === "none" && (
              <Field
                containerStyle={{ flex: 1 }}
                label="종료 날짜 (선택)"
                hint="연속 일정"
                placeholder={e.date}
                autoCapitalize="none"
                autoCorrect={false}
                value={e.endDate ?? ""}
                onChangeText={(v) =>
                  change({ endDate: v.trim() ? v : undefined })
                }
              />
            )}
          </View>
        )}

        {e.kind !== "journal" && (
          <Field
            label={e.kind === "code" ? "근무 코드 (예: N)" : "이름"}
            hint={e.kind === "code" ? "근무표 입력용 약어" : "필수"}
            placeholder={TITLE_PLACEHOLDER[e.kind]}
            autoCapitalize={e.kind === "code" ? "characters" : "sentences"}
            value={e.title}
            onChangeText={(title) => change({ title })}
          />
        )}

        {e.kind === "event" && (
          <Field
            label="장소 (선택)"
            hint="일간 목록에 표시"
            placeholder="예: 강남역 3번 출구, 병원 본관"
            value={e.location ?? ""}
            onChangeText={(v) => change({ location: v || undefined })}
          />
        )}

        {timed && (
          <>
            <View style={s.divider} />
            <View style={{ gap: 8 }}>
              <View style={s.rowBetween}>
                <Text style={s.groupLabel}>시간 설정</Text>
                <Text
                  style={[
                    s.caption,
                    overnight && { color: c.accent, fontWeight: "600" },
                  ]}
                >
                  {!e.start && !e.end
                    ? "비워 두면 종일"
                    : overnight
                      ? "야간 · 다음 날 종료"
                      : "24시간 HH:MM"}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Field
                  containerStyle={{ flex: 1 }}
                  label="시작 HH:MM"
                  accessibilityLabel="시작 HH:MM · 종일은 비워 두세요"
                  placeholder="09:00"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={e.start}
                  onChangeText={(start) => change({ start })}
                />
                <Field
                  containerStyle={{ flex: 1 }}
                  label="종료 HH:MM"
                  placeholder="18:00"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={e.end}
                  onChangeText={(end) => change({ end })}
                />
              </View>
              {Boolean(e.start || e.end) && (
                <View style={{ alignItems: "flex-start" }}>
                  <Btn
                    compact
                    tone="ghost"
                    text="시간 비우고 종일로 전환"
                    onPress={() => change({ start: "", end: "" })}
                  />
                </View>
              )}
            </View>
          </>
        )}

        {e.kind === "journal" && (
          <>
            <View style={s.divider} />
            <View style={s.group}>
              <Text style={s.groupLabel}>하루 기분</Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {["😊 좋음", "😐 보통", "😢 힘듦"].map((m) => (
                  <Btn
                    key={m}
                    full
                    compact
                    text={m}
                    chosen={e.mood === m}
                    tone={e.mood === m ? "default" : "outline"}
                    onPress={() => change({ mood: e.mood === m ? "" : m })}
                  />
                ))}
              </View>
            </View>
            <View style={s.group}>
              <Text style={s.groupLabel}>근무 강도</Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {["🟢 가벼움", "🟡 보통", "🔴 바쁨"].map((i) => (
                  <Btn
                    key={i}
                    full
                    compact
                    text={i}
                    chosen={e.intensity === i}
                    tone={e.intensity === i ? "default" : "outline"}
                    onPress={() =>
                      change({ intensity: e.intensity === i ? "" : i })
                    }
                  />
                ))}
              </View>
            </View>
          </>
        )}
      </View>

      {/* 3. 일정·근무 전용 옵션 그룹 (반복 · 공개 범위 · 시작 알림) */}
      {schedulable && (
        <View style={[s.section, { padding: 14, gap: 12 }]}>
          <Text style={s.sub}>반복 및 공유 옵션</Text>

          <View style={s.group}>
            <Text style={s.groupLabel}>반복</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(
                [
                  ["none", "한 번"],
                  ["daily", "매일"],
                  ["weekly", "매주"],
                  ["monthly", "매월"],
                ] as const
              ).map(([k, v]) => (
                <Btn
                  key={k}
                  full
                  compact
                  text={v}
                  chosen={e.repeat === k}
                  tone={e.repeat === k ? "default" : "outline"}
                  onPress={() =>
                    change({
                      repeat: k,
                      ...(k !== "none" ? { endDate: undefined } : null),
                    })
                  }
                />
              ))}
            </View>
          </View>

          <View style={s.divider} />

          <View style={s.group}>
            <View style={s.rowBetween}>
              <Text style={s.groupLabel}>공개 범위</Text>
              <Text style={s.caption}>{VISIBILITY_CAPTION[e.visibility]}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(
                [
                  ["private", "비공개"],
                  ["busy", "바쁨만"],
                  ["detail", "상세 공개"],
                ] as const
              ).map(([k, v]) => (
                <Btn
                  key={k}
                  full
                  compact
                  text={v}
                  chosen={e.visibility === k}
                  tone={e.visibility === k ? "default" : "outline"}
                  onPress={() => change({ visibility: k })}
                />
              ))}
            </View>
          </View>

          <View style={s.divider} />

          <View style={s.rowBetween}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.groupLabel}>
                {Platform.OS === "ios" ? "시작 알림" : "시작 알림 (iOS 전용)"}
              </Text>
              <Text style={s.caption}>
                {e.start
                  ? `${e.start} 시작 시각에 알림을 보내요`
                  : "종일 항목은 당일 09:00에 알림을 보내요"}
              </Text>
            </View>
            <Switch
              disabled={Platform.OS !== "ios"}
              value={Platform.OS === "ios" && !!e.remind}
              onValueChange={(remind) => {
                if (Platform.OS === "ios") change({ remind });
              }}
            />
          </View>
        </View>
      )}

      {/* 인라인 입력 오류 안내 */}
      {!!err && (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{err}</Text>
        </View>
      )}

      {/* 하단 저장 · 취소 액션 위계 */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn
          tone="outline"
          text={isEditing ? "수정 취소" : "작성 취소"}
          onPress={close}
          style={{ minWidth: 96 }}
        />
        <Btn
          full
          chosen
          text={`${KIND_LABEL[e.kind]} 저장`}
          onPress={submit}
        />
      </View>
    </View>
  );
}
