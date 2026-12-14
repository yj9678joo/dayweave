import { useState } from "react";
import { Text, View } from "react-native";
import * as Picker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Photos from "expo-image-picker";
import { dates, rosterChanges, type Item, type Entry } from "./domain";
import { backend } from "./backend";
import { Btn, Field, alert, s, message } from "./ui";
import { PhotoRows } from "./PhotoRows";
import { csvRow, rowForMonth } from "./rosterRows";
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
  const days = dates(month);
  const [values, set] = useState(() =>
    days.map(
      (date) =>
        items.find((i) => i.body.imported && i.body.date === date)?.body
          .title ?? "",
    ),
  );
  const [rows, setRows] = useState<string[][]>([]),
    [asset, setAsset] = useState<Photos.ImagePickerAsset | null>(null);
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
    setAsset(null);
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
            (c) =>
              c.date.slice(8) +
              "일 · " +
              (items.find((i) => i.id === c.id)?.body.title ?? "빈칸") +
              " → " +
              (c.body?.title ?? "삭제"),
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
  return (
    <View style={s.card}>
      <Text style={s.sub}>{month} 근무표</Text>
      <Text>
        먼저 근무 코드를 등록하세요. 빈칸으로 바꾼 기존 근무는 저장 전에 확인할
        수 있어요.
      </Text>
      <Btn text="CSV에서 내 행 선택" onPress={pick} />
      <Btn text="사진에서 근무 읽기" disabled={!signed} onPress={photo} />
      {asset && (
        <PhotoRows
          asset={asset}
          cancel={() => setAsset(null)}
          submit={upload}
        />
      )}
      {rows.slice(1).map((row, i) => (
        <Btn
          key={i}
          text={row[0] || String(i + 1) + "행"}
          onPress={() => {
            try {
              set(rowForMonth(rows[0], row, days.length));
              setRows([]);
            } catch (e) {
              alert("양식 확인", message(e));
            }
          }}
        />
      ))}
      {days.map((d, i) => (
        <Field
          key={d}
          label={d}
          value={values[i]}
          onChangeText={(v) =>
            set((a) => a.map((old, j) => (j === i ? v : old)))
          }
        />
      ))}
      <View style={s.row}>
        <Btn text="변경분 확인" chosen onPress={confirm} />
        <Btn text="닫기" onPress={close} />
      </View>
    </View>
  );
}
