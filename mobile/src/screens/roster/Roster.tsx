import { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import * as Picker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Photos from "expo-image-picker";
import { dates, rosterChanges, type Entry, type Item } from "../../shared/domain";
import { backend } from "../../shared/backend";
import { Btn, Tag, alert, c, message, role, s } from "../../shared/ui";
import { PhotoRows } from "./PhotoRows";
import { csvRow, rowForMonth } from "../../features/roster/rosterRows";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function Roster({
  month,
  items,
  save,
  close,
  signed,
}: {
  month: string;
  items: Item[];
  save: (rows: { id?: string; body: Entry | null }[]) => void;
  close: () => void;
  signed: boolean;
}) {
  const days = useMemo(() => dates(month), [month]);
  const initialEntries = useMemo(
    () =>
      days.map(
        (date) =>
          items.find((i) => i.body.imported && i.body.date === date)?.body,
      ),
    [days, items],
  );
  const initialValues = useMemo(
    () => initialEntries.map((body) => body?.title ?? ""),
    [initialEntries],
  );
  const [values, set] = useState<string[]>(() => initialValues);
  const [rows, setRows] = useState<string[][]>([]);
  const [asset, setAsset] = useState<Photos.ImagePickerAsset | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [sourceNote, setSourceNote] = useState("");

  const codes = useMemo(
    () => items.filter((i) => i.body.kind === "code"),
    [items],
  );
  const codeMap = useMemo(
    () => new Map(codes.map((i) => [i.body.title, i.body])),
    [codes],
  );

  const summary = useMemo(() => {
    let added = 0;
    let updated = 0;
    let removed = 0;
    const unknown = new Set<string>();

    days.forEach((_, idx) => {
      const next = (values[idx] ?? "").trim();
      const before = initialEntries[idx];
      const prev = before?.title ?? "";
      const rule = next ? codeMap.get(next) : undefined;
      if (next && !rule) unknown.add(next);
      if (!next) {
        if (before) removed++;
        return;
      }
      if (!before) {
        added++;
        return;
      }
      if (
        prev !== next ||
        (rule && (before.start !== rule.start || before.end !== rule.end))
      ) {
        updated++;
      }
    });

    return {
      added,
      updated,
      removed,
      total: added + updated + removed,
      unknown: Array.from(unknown),
    };
  }, [days, values, initialEntries, codeMap]);

  async function pick() {
    try {
      const r = await Picker.getDocumentAsync({
        type: [
          "text/csv",
          "text/comma-separated-values",
          "public.comma-separated-values",
        ],
      });
      if (r.canceled) return;
      const picked = r.assets[0];
      const file = picked.file ?? new File(picked.uri);
      if ((file.size ?? picked.size ?? 0) > 1000000)
        throw Error("1MB 이하 CSV를 선택해 주세요.");
      const table = (await file.text())
        .replace(/^\uFEFF/, "")
        .trimEnd()
        .split(/\r?\n/)
        .map(csvRow);
      setRows(table);
    } catch (e) {
      alert("CSV", message(e));
    }
  }

  async function photo() {
    if (!backend || !signed) return;
    try {
      const img = await Photos.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 1,
      });
      if (img.canceled) return;
      setAsset(img.assets[0]);
    } catch (e) {
      alert("사진 선택", message(e));
    }
  }

  async function upload(images: string[]) {
    if (!backend) return;
    if (images.join("").length > 5500000)
      throw Error("선택 범위를 줄여 주세요.");
    const result = await backend.functions.invoke("recognize-roster", {
      body: { images, days: days.length },
    });
    if (result.error) throw result.error;
    if (
      !Array.isArray(result.data?.values) ||
      result.data.values.length !== days.length
    )
      throw Error("날짜 열을 확인할 수 없습니다.");
    set(result.data.values);
    setSourceNote("사진 인식 결과를 날짜 칸에 채웠어요.");
    setAsset(null);
  }

  function applyQuickCode(codeTitle: string) {
    const target =
      focused !== null
        ? focused
        : Math.max(
            0,
            values.findIndex((v) => !v.trim()),
          );
    set((prev) => prev.map((old, idx) => (idx === target ? codeTitle : old)));
    setFocused(codeTitle ? Math.min(days.length - 1, target + 1) : target);
  }

  function confirm() {
    try {
      const changes = rosterChanges(month, values, items);
      if (!changes.length) {
        alert("변경된 근무가 없습니다.");
        return;
      }
      alert(
        "변경 확인",
        changes
          .map(
            (ch) =>
              ch.date.slice(8) +
              "일 · " +
              (items.find((i) => i.id === ch.id)?.body.title ?? "빈칸") +
              " → " +
              (ch.body?.title ?? "삭제"),
          )
          .join("\n"),
        [
          { text: "취소" },
          {
            text: "일괄 저장",
            onPress: () => {
              save(changes);
              close();
            },
          },
        ],
      );
    } catch (e) {
      alert("미리보기", message(e));
    }
  }

  const monthTitle = `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월 근무표`;

  return (
    <View style={{ gap: 12 }}>
      {/* 상단 월간 근무표 헤더 */}
      <View style={{ gap: 4 }}>
        <View style={s.rowBetween}>
          <Tag who="나" label="월간 일괄 등록" />
          <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
            {month} · {days.length}일
          </Text>
        </View>
        <Text style={s.title}>{monthTitle}</Text>
        <Text style={s.muted}>
          먼저 근무 코드를 등록하세요. 개인 약속은 그대로 보존되며, 빈칸으로 바꾼
          기존 근무는 저장 전에 한 번 더 확인할 수 있어요.
        </Text>
      </View>

      {/* 빠른 불러오기 (CSV 행 선택 · 사진 OCR) */}
      <View style={[s.section, { padding: 13, gap: 10 }]}>
        <View style={s.rowBetween}>
          <Text style={s.sub}>파일·사진에서 채우기</Text>
          {!!sourceNote && <Text style={s.caption}>{sourceNote}</Text>}
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn
            full
            compact
            tone="outline"
            text="CSV에서 내 행 선택"
            onPress={pick}
          />
          <Btn
            full
            compact
            tone="outline"
            text="사진에서 근무 읽기"
            disabled={!signed}
            onPress={photo}
          />
        </View>

        {!signed && (
          <Text style={s.caption}>
            사진 인식은 계정 로그인과 인터넷 연결 시 활성화돼요. 로컬·오프라인에서는
            CSV 불러오기나 아래 직접 입력을 이용해 주세요.
          </Text>
        )}

        {asset && (
          <PhotoRows
            asset={asset}
            cancel={() => setAsset(null)}
            submit={upload}
          />
        )}

        {rows.length > 1 && (
          <View
            style={{
              padding: 11,
              borderRadius: 10,
              backgroundColor: c.accentSoft,
              gap: 8,
            }}
          >
            <View style={s.rowBetween}>
              <Text style={[s.groupLabel, { color: c.accent }]}>
                본인 이름(행)을 선택하세요 ({rows.length - 1}개 행)
              </Text>
              <Btn
                compact
                tone="ghost"
                text="목록 닫기"
                onPress={() => setRows([])}
              />
            </View>
            <View style={s.row}>
              {rows.slice(1).map((row, i) => {
                const rowLabel = row[0] || String(i + 1) + "행";
                return (
                  <Btn
                    key={i}
                    compact
                    tone="outline"
                    text={rowLabel}
                    onPress={() => {
                      try {
                        set(rowForMonth(rows[0], row, days.length));
                        setSourceNote(`CSV '${rowLabel}' 행 반영됨`);
                        setRows([]);
                      } catch (e) {
                        alert("양식 확인", message(e));
                      }
                    }}
                  />
                );
              })}
            </View>
          </View>
        )}
      </View>

      {/* 등록된 근무 코드 사전 안내 및 빠른 탭 입력 */}
      {codes.length > 0 ? (
        <View style={[s.section, { padding: 12, gap: 8 }]}>
          <View style={s.rowBetween}>
            <Text style={s.groupLabel}>등록된 근무 코드</Text>
            <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
              {focused !== null
                ? `${days[focused].slice(8)}일 칸 선택됨 · 탭하여 입력`
                : "날짜 칸 선택 후 탭하여 빠른 입력"}
            </Text>
          </View>
          <View style={s.row}>
            {codes.map((item) => {
              const time = item.body.start
                ? `${item.body.start}–${item.body.end}`
                : "종일";
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`코드 ${item.body.title} 빠른 입력`}
                  onPress={() => applyQuickCode(item.body.title)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingVertical: 5,
                    paddingHorizontal: 9,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: pressed ? c.accentSoft : c.paper,
                  })}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "700",
                      color: c.accent,
                    }}
                  >
                    {item.body.title}
                  </Text>
                  <Text
                    style={[
                      s.caption,
                      { fontVariant: ["tabular-nums"] },
                    ]}
                  >
                    {time}
                  </Text>
                </Pressable>
              );
            })}
            {focused !== null && Boolean(values[focused]?.trim()) && (
              <Btn
                compact
                tone="ghost"
                text="선택 칸 비우기"
                onPress={() => applyQuickCode("")}
              />
            )}
          </View>
        </View>
      ) : (
        <View style={s.noticeBox}>
          <Text style={[s.body, { fontWeight: "600", color: c.accent }]}>
            등록된 근무 코드가 아직 없어요
          </Text>
          <Text style={s.muted}>
            저장하려면 먼저 닫기를 눌러 코드 추가에서 D, E, N, OFF 같은 근무
            코드를 등록해 주세요.
          </Text>
        </View>
      )}

      {/* 날짜별 근무 코드 입력 시트 (YYYY-MM-DD 접근성 라벨 보존, 360px 1행 레이아웃) */}
      <View style={s.section}>
        <View
          style={[
            s.rowBetween,
            {
              paddingVertical: 9,
              paddingHorizontal: 12,
              backgroundColor: c.paper,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
            },
          ]}
        >
          <Text style={s.groupLabel}>날짜별 근무 코드</Text>
          <Text style={s.caption}>비워 두면 휴무·기존 근무 삭제</Text>
        </View>

        {days.map((d, i) => {
          const dt = new Date(d + "T12:00:00");
          const dow = dt.getDay();
          const trimmed = (values[i] ?? "").trim();
          const before = initialValues[i] ?? "";
          const isChanged = trimmed !== before;
          const isUnknown = Boolean(trimmed && !codeMap.has(trimmed));
          const isFocused = focused === i;
          const matchedRule = trimmed ? codeMap.get(trimmed) : undefined;

          let stateLabel = "";
          let stateColor = c.subtle;
          if (isUnknown) {
            stateLabel = "미등록";
            stateColor = c.danger;
          } else if (isChanged) {
            if (!before && trimmed) {
              stateLabel = "신규";
              stateColor = c.accent;
            } else if (before && !trimmed) {
              stateLabel = `${before} 삭제`;
              stateColor = c.danger;
            } else {
              stateLabel = `${before}→${trimmed}`;
              stateColor = c.accent;
            }
          } else if (matchedRule) {
            stateLabel = matchedRule.start
              ? `${matchedRule.start}–${matchedRule.end}`
              : "종일";
          }

          return (
            <View
              key={d}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: 8,
                paddingHorizontal: 12,
                gap: 10,
                borderBottomWidth: i < days.length - 1 ? 1 : 0,
                borderBottomColor: c.border,
                backgroundColor: isFocused
                  ? c.accentSoft
                  : isChanged
                    ? "#f6f7fd"
                    : c.surface,
              }}
            >
              <View style={{ width: 138, gap: 1 }}>
                <View style={[s.row, { gap: 5 }]}>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "700",
                      fontVariant: ["tabular-nums"],
                      color:
                        dow === 0
                          ? c.danger
                          : dow === 6
                            ? role.나.text
                            : c.ink,
                    }}
                  >
                    {d.slice(8)}일 ({WEEKDAYS[dow]})
                  </Text>
                  {!!stateLabel && (
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11,
                        fontWeight: isChanged || isUnknown ? "700" : "500",
                        color: stateColor,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {stateLabel}
                    </Text>
                  )}
                </View>
                <Text
                  style={{
                    fontSize: 11,
                    color: c.subtle,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {d}
                </Text>
              </View>

              <TextInput
                accessibilityLabel={d}
                value={values[i]}
                placeholder="빈칸"
                placeholderTextColor="#9497b0"
                autoCorrect={false}
                onFocus={() => setFocused(i)}
                onChangeText={(v) =>
                  set((a) => a.map((old, j) => (j === i ? v : old)))
                }
                style={{
                  flex: 1,
                  minWidth: 0,
                  borderWidth: 1,
                  borderColor: isUnknown
                    ? c.danger
                    : isFocused
                      ? c.accent
                      : isChanged
                        ? "#9aa3dc"
                        : c.line,
                  backgroundColor: c.surface,
                  paddingVertical: 7,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  fontSize: 14,
                  fontWeight: trimmed ? "700" : "400",
                  color: isUnknown ? c.danger : c.ink,
                }}
              />
            </View>
          );
        })}
      </View>

      {/* 변경 요약 미리보기 배너 */}
      {summary.unknown.length > 0 ? (
        <View style={s.errorBox}>
          <Text style={s.errorText}>
            사전에 없는 근무 코드({summary.unknown.join(", ")})가 입력되어 있어요.
            코드를 확인하거나 먼저 코드 사전에 등록해 주세요.
          </Text>
        </View>
      ) : summary.total > 0 ? (
        <View style={s.noticeBox}>
          <Text style={[s.body, { fontWeight: "700", color: c.accent }]}>
            변경 예정 {summary.total}건 · 신규 {summary.added} / 수정{" "}
            {summary.updated} / 삭제 {summary.removed}
          </Text>
          <Text style={s.muted}>
            변경분 확인을 누르면 날짜별 내역을 다시 확인한 뒤 한 번에 저장해요.
          </Text>
        </View>
      ) : null}

      {/* 하단 저장 확인 · 닫기 위계 */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn
          tone="outline"
          text="닫기"
          onPress={close}
          style={{ minWidth: 88 }}
        />
        <Btn full chosen text="변경분 확인" onPress={confirm} />
      </View>
    </View>
  );
}
