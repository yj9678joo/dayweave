import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  Text,
  View,
  StyleSheet,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { c } from "../../shared/ui";

/**
 * DayPanel: ~50% bottom sheet with full-app outside press-catcher that dismisses
 * without clicking through to underlying dates. Supports drag expand (~84%) / dismiss.
 */
export function DayPanel({
  open,
  expanded,
  onToggleExpand,
  onClose,
  suspendEscape = false,
  headerLeft,
  children,
}: {
  open: boolean;
  expanded: boolean;
  onToggleExpand: (next: boolean) => void;
  onClose: () => void;
  suspendEscape?: boolean;
  headerLeft: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [dragState] = useState(() => {
    const enter = new Animated.Value(0);
    const dragY = new Animated.Value(0);
    return {
      enter,
      dragY,
      slideY: enter.interpolate({
        inputRange: [0, 1],
        outputRange: [320, 0],
      }),
    };
  });

  useEffect(() => {
    if (!open) {
      dragState.enter.setValue(0);
      dragState.dragY.setValue(0);
      return;
    }
    dragState.dragY.setValue(0);
    Animated.timing(dragState.enter, {
      toValue: 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [open, dragState]);

  useEffect(() => {
    if (
      !open ||
      suspendEscape ||
      Platform.OS !== "web" ||
      typeof window === "undefined"
    )
      return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, suspendEscape, onClose]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) {
            dragState.dragY.setValue(g.dy);
          } else {
            dragState.dragY.setValue(g.dy * 0.25);
          }
        },
        onPanResponderRelease: (_, g) => {
          const dy = g.dy;
          const vy = g.vy;
          Animated.spring(dragState.dragY, {
            toValue: 0,
            useNativeDriver: Platform.OS !== "web",
            bounciness: 0,
          }).start();
          if (dy < -36 || vy < -0.5) {
            onToggleExpand(true);
          } else if (dy > 52 || vy > 0.65) {
            if (expanded) {
              onToggleExpand(false);
            } else {
              onClose();
            }
          }
        },
        onPanResponderTerminate: () => {
          dragState.dragY.setValue(0);
        },
      }),
    [dragState, expanded, onToggleExpand, onClose],
  );

  if (!open) return null;

  const sheetLayer = (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          justifyContent: "flex-end",
          zIndex: 30,
        },
      ]}
    >
      {/* Full-app outside press-catcher: dismisses sheet only, blocks underlying dates/controls */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="일정 시트 바깥 닫기"
        onPress={onClose}
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: "rgba(27, 27, 45, 0.12)" },
        ]}
      />
      <Animated.View
        accessibilityViewIsModal
        style={
          {
            width: "100%",
            height: expanded ? "84%" : "50%",
            backgroundColor: c.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            borderTopWidth: 1,
            borderColor: c.border,
            paddingBottom: Math.max(insets.bottom, 8),
            overflow: "hidden",
            transform: [
              { translateY: dragState.slideY },
              { translateY: dragState.dragY },
            ],
            ...(Platform.OS === "web"
              ? { boxShadow: "0 -10px 28px rgba(27, 27, 45, 0.12)" }
              : {
                  shadowColor: "#1b1b2d",
                  shadowOffset: { width: 0, height: -4 },
                  shadowOpacity: 0.08,
                  shadowRadius: 12,
                  elevation: 10,
                }),
          } as unknown as ViewStyle
        }
      >
        <View
          {...responder.panHandlers}
          style={{
            backgroundColor: c.surface,
            borderBottomWidth: 1,
            borderBottomColor: c.hairline,
            paddingTop: 7,
            paddingBottom: 9,
            paddingHorizontal: 16,
            gap: 4,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              expanded ? "시트 절반 크기로 줄이기" : "시트 크게 펼치기"
            }
            onPress={() => onToggleExpand(!expanded)}
            style={{
              alignItems: "center",
              paddingVertical: 2,
            }}
          >
            <View
              style={{
                width: 34,
                height: 3.5,
                borderRadius: 2,
                backgroundColor: "#d1d4e2",
              }}
            />
          </Pressable>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>{headerLeft}</View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="일정 패널 닫기"
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => ({
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.5 : 0.78,
              })}
            >
              <Text
                style={{
                  fontSize: 16,
                  lineHeight: 18,
                  fontWeight: "500",
                  color: c.subtle,
                }}
              >
                ×
              </Text>
            </Pressable>
          </View>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
      </Animated.View>
    </View>
  );

  if (Platform.OS === "ios") {
    return (
      <KeyboardAvoidingView
        behavior="padding"
        style={StyleSheet.absoluteFill}
      >
        {sheetLayer}
      </KeyboardAvoidingView>
    );
  }
  return sheetLayer;
}
