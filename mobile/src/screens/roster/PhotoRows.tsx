import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Btn, s, message } from "../../shared/ui";
type Point = { x: number; y: number };
export function PhotoRows({
  asset,
  submit,
  cancel,
}: {
  asset: { uri: string; width: number; height: number };
  submit: (bands: string[]) => Promise<void>;
  cancel: () => void;
}) {
  const [w, width] = useState(0),
    [marks, set] = useState<Point[]>([]),
    [busy, working] = useState(false),
    [err, error] = useState("");
  const prompts = [
    "날짜 숫자 영역의 왼쪽 위를 누르세요.",
    "마지막 날짜의 오른쪽 아래를 누르세요.",
    "본인 행의 위쪽 경계를 누르세요.",
    "본인 행의 아래쪽 경계를 누르세요.",
  ];
  const [a, b, top, bottom] = marks;
  const bands =
    a && b
      ? [
          { y: a.y, h: b.y - a.y },
          ...(bottom ? [{ y: top.y, h: bottom.y - top.y }] : []),
        ]
      : [];
  async function send() {
    working(true);
    error("");
    try {
      if (
        !bottom ||
        b.x <= a.x ||
        b.y <= a.y ||
        bottom.y <= top.y ||
        top.y < b.y
      )
        throw Error("선택 영역을 다시 지정하세요.");
      const images: string[] = [];
      for (const band of bands) {
        const ctx = ImageManipulator.manipulate(asset.uri);
        ctx.crop({
          originX: a.x,
          originY: band.y,
          width: b.x - a.x,
          height: band.h,
        });
        const ref = await ctx.renderAsync();
        const saved = await ref.saveAsync({
          base64: true,
          format: SaveFormat.JPEG,
          compress: 0.9,
        });
        if (!saved.base64) throw Error("이미지를 준비하지 못했습니다.");
        images.push(saved.base64);
      }
      await submit(images);
    } catch (e) {
      error(message(e));
    } finally {
      working(false);
    }
  }
  return (
    <View style={s.card}>
      <Text>
        {prompts[marks.length] ?? "표시된 두 영역만 Google OCR로 전송합니다."}
      </Text>
      <Pressable
        onLayout={(e) => width(e.nativeEvent.layout.width)}
        style={{ width: "100%", aspectRatio: asset.width / asset.height }}
        onPress={(e) => {
          if (!w || marks.length >= 4) return;
          const scale = asset.width / w;
          set([
            ...marks,
            {
              x: Math.min(
                asset.width,
                Math.max(0, Math.round(e.nativeEvent.locationX * scale)),
              ),
              y: Math.min(
                asset.height,
                Math.max(0, Math.round(e.nativeEvent.locationY * scale)),
              ),
            },
          ]);
        }}
      >
        <Image
          pointerEvents="none"
          source={{ uri: asset.uri }}
          style={{ width: "100%", height: "100%" }}
        />
        {bands.map((band, i) => (
          <View
            pointerEvents="none"
            key={i}
            style={{
              position: "absolute",
              borderWidth: 2,
              borderColor: "#15965e",
              left: (a.x * w) / asset.width,
              top: (band.y * w) / asset.width,
              width: (Math.max(0, b.x - a.x) * w) / asset.width,
              height: (Math.max(0, band.h) * w) / asset.width,
            }}
          />
        ))}
      </Pressable>
      {!!err && <Text>{err}</Text>}
      <View style={s.row}>
        <Btn text="다시 선택" disabled={busy} onPress={() => set([])} />
        <Btn text="취소" disabled={busy} onPress={cancel} />
        <Btn
          text={busy ? "인식 중…" : "선택 영역 전송"}
          disabled={busy || marks.length !== 4}
          onPress={send}
        />
      </View>
    </View>
  );
}
