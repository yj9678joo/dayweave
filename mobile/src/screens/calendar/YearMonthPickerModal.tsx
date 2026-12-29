import {
  type ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  StyleSheet,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { c, s, Btn } from "../../shared/ui";

const PICKER_YEARS = Array.from({ length: 150 }, (_, i) => 1950 + i);
const PICKER_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const WHEEL_ITEM_H = 38;
const WHEEL_VISIBLE_ROWS = 5;
const WHEEL_PAD_H = ((WHEEL_VISIBLE_ROWS - 1) / 2) * WHEEL_ITEM_H;

function WheelColumn({
  values,
  selectedValue,
  formatItem,
  unitLabel,
  prevLabel,
  nextLabel,
  onSelect,
}: {
  values: readonly number[];
  selectedValue: number;
  formatItem: (v: number) => string;
  unitLabel: string;
  prevLabel: string;
  nextLabel: string;
  onSelect: (v: number) => void;
}) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const programmaticUntil = useRef(0);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedIndex = Math.max(0, values.indexOf(selectedValue));

  const scrollToIndex = useCallback((idx: number, animated: boolean) => {
    const clamped = Math.max(0, Math.min(values.length - 1, idx));
    programmaticUntil.current = Date.now() + (animated ? 280 : 100);
    scrollRef.current?.scrollTo({
      y: clamped * WHEEL_ITEM_H,
      animated,
    });
  }, [values.length]);

  const mountedRef = useRef(false);
  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    const id = setTimeout(() => {
      scrollToIndex(selectedIndex, false);
    }, 0);
    return () => clearTimeout(id);
  }, [scrollToIndex, selectedIndex]);

  useEffect(() => {
    return () => {
      if (snapTimer.current) clearTimeout(snapTimer.current);
    };
  }, []);

  const chooseIndex = (idx: number, animated = true) => {
    const clamped = Math.max(0, Math.min(values.length - 1, idx));
    const nextVal = values[clamped];
    if (nextVal !== selectedValue) {
      onSelect(nextVal);
    }
    scrollToIndex(clamped, animated);
  };

  return (
    <View
      style={{
        flex: 1,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 12,
        overflow: "hidden",
        backgroundColor: c.paper,
      }}
    >
      <View
        style={[
          s.rowBetween,
          {
            paddingHorizontal: 8,
            paddingVertical: 5,
            borderBottomWidth: 1,
            borderBottomColor: c.hairline,
            backgroundColor: c.surface,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={prevLabel}
          disabled={selectedIndex <= 0}
          onPress={() => chooseIndex(selectedIndex - 1)}
          style={{
            paddingHorizontal: 7,
            paddingVertical: 2,
            opacity: selectedIndex <= 0 ? 0.35 : 1,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: c.muted }}>
            −
          </Text>
        </Pressable>
        <Text
          style={{
            fontSize: 12,
            fontWeight: "700",
            color: c.ink,
            fontVariant: ["tabular-nums"],
          }}
        >
          {unitLabel}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={nextLabel}
          disabled={selectedIndex >= values.length - 1}
          onPress={() => chooseIndex(selectedIndex + 1)}
          style={{
            paddingHorizontal: 7,
            paddingVertical: 2,
            opacity: selectedIndex >= values.length - 1 ? 0.35 : 1,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: c.muted }}>
            +
          </Text>
        </Pressable>
      </View>

      <View
        style={{
          height: WHEEL_ITEM_H * WHEEL_VISIBLE_ROWS,
          position: "relative",
        }}
      >
        {/* 중앙 스냅 강조 레일 */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 6,
            right: 6,
            top: WHEEL_PAD_H,
            height: WHEEL_ITEM_H,
            borderRadius: 9,
            backgroundColor: c.accentSoft,
            borderWidth: 1,
            borderColor: "#d6daf4",
          }}
        />
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          snapToInterval={WHEEL_ITEM_H}
          decelerationRate="fast"
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingVertical: WHEEL_PAD_H,
          }}
          onScroll={(e) => {
            if (Date.now() < programmaticUntil.current) return;
            const y = e.nativeEvent.contentOffset.y;
            const idx = Math.max(
              0,
              Math.min(values.length - 1, Math.round(y / WHEEL_ITEM_H)),
            );
            const candidate = values[idx];
            if (candidate !== undefined && candidate !== selectedValue) {
              onSelect(candidate);
            }
            if (Platform.OS === "web") {
              if (snapTimer.current) clearTimeout(snapTimer.current);
              snapTimer.current = setTimeout(() => {
                if (Date.now() < programmaticUntil.current) return;
                scrollToIndex(idx, true);
              }, 130);
            }
          }}
          onMomentumScrollEnd={(e) => {
            if (Date.now() < programmaticUntil.current) return;
            const idx = Math.max(
              0,
              Math.min(
                values.length - 1,
                Math.round(e.nativeEvent.contentOffset.y / WHEEL_ITEM_H),
              ),
            );
            const candidate = values[idx];
            if (candidate !== undefined && candidate !== selectedValue) {
              onSelect(candidate);
            }
          }}
        >
          {values.map((val, idx) => {
            const selected = val === selectedValue;
            return (
              <Pressable
                key={val}
                accessibilityRole="button"
                accessibilityLabel={formatItem(val)}
                accessibilityState={{ selected }}
                onPress={() => chooseIndex(idx)}
                style={{
                  height: WHEEL_ITEM_H,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: selected ? 16 : 14,
                    fontWeight: selected ? "700" : "500",
                    color: selected ? c.accent : c.muted,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatItem(val)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

export function YearMonthPickerModal({
  open,
  year,
  month,
  currentYear,
  currentMonth,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  year: number;
  month: number;
  currentYear: number;
  currentMonth: number;
  onCancel: () => void;
  onConfirm: (nextYear: number, nextMonth: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const [draftYear, setDraftYear] = useState(year);
  const [draftMonth, setDraftMonth] = useState(month);
  const [jumpSeq, setJumpSeq] = useState(0);
  const [sheetAnim] = useState(() => {
    const value = new Animated.Value(0);
    return {
      value,
      translateY: value.interpolate({
        inputRange: [0, 1],
        outputRange: [280, 0],
      }),
    };
  });

  useEffect(() => {
    if (!open) {
      sheetAnim.value.setValue(0);
      return;
    }
    Animated.timing(sheetAnim.value, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [open, sheetAnim]);

  useEffect(() => {
    if (!open || Platform.OS !== "web" || typeof window === "undefined") return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 55,
          justifyContent: "flex-end",
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="연월 선택 닫기"
        onPress={onCancel}
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: "rgba(27, 27, 45, 0.34)" },
        ]}
      />
      <Animated.View
        style={{
          width: "100%",
          backgroundColor: c.surface,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderTopWidth: 1,
          borderColor: c.border,
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 14),
          gap: 12,
          transform: [{ translateY: sheetAnim.translateY }],
          overflow: "hidden",
        }}
      >
        <View style={{ alignItems: "center", paddingBottom: 2 }}>
          <View
            style={{
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: c.line,
            }}
          />
        </View>
        <View style={s.rowBetween}>
          <Text style={s.sub}>연도 · 월 이동</Text>
          <Btn
            compact
            tone="outline"
            text="이번 달"
            onPress={() => {
              setDraftYear(currentYear);
              setDraftMonth(currentMonth);
              setJumpSeq((n) => n + 1);
            }}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <WheelColumn
            key={"year-" + jumpSeq}
            values={PICKER_YEARS}
            selectedValue={draftYear}
            formatItem={(y) => `${y}년`}
            unitLabel={`${draftYear}년`}
            prevLabel="이전 연도"
            nextLabel="다음 연도"
            onSelect={setDraftYear}
          />
          <WheelColumn
            key={"month-" + jumpSeq}
            values={PICKER_MONTHS}
            selectedValue={draftMonth}
            formatItem={(m) => `${m}월`}
            unitLabel={`${draftMonth}월`}
            prevLabel="이전 월 선택"
            nextLabel="다음 월 선택"
            onSelect={setDraftMonth}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn full tone="outline" text="취소" onPress={onCancel} />
          <Btn
            full
            chosen
            text="이동"
            onPress={() => onConfirm(draftYear, draftMonth)}
          />
        </View>
      </Animated.View>
    </View>
  );
}
