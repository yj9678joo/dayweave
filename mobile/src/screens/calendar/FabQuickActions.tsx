import { useState, useEffect, useRef, type ComponentRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { Entry } from "../../shared/domain";
import { c } from "../../shared/ui";

export type FabAction = Entry["kind"];

// Six quick-add menu rows preserving all six record kinds including 근무
export const FAB_MENU_ITEMS: readonly {
  label: string;
  action: FabAction;
}[] = [
  { label: "일정", action: "event" },
  { label: "근무", action: "shift" },
  { label: "하루 기록", action: "journal" },
  { label: "투두", action: "todo" },
  { label: "디데이", action: "countdown" },
  { label: "근무코드 추가", action: "code" },
];

type WebFocusableNode = {
  focus?: () => void;
  scrollIntoView?: (options?: { block?: string }) => void;
  getAttribute?: (name: string) => string | null;
  textContent?: string | null;
};

type WebKeyDownEvent = {
  key: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
};

const WEB_FOCUS_MENU_ITEM_STYLE = {
  backgroundColor: c.accentSoft,
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineColor: c.accent,
  outlineOffset: -2,
} as object;

const WEB_FOCUS_FAB_STYLE = {
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineColor: c.accent,
  outlineOffset: 2,
} as object;

function MenuLineIcon({ action }: { action: FabAction }) {
  const stroke = c.accent;
  if (action === "event") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 4,
          borderWidth: 1.6,
          borderColor: stroke,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            height: 4.5,
            borderBottomWidth: 1.5,
            borderBottomColor: stroke,
          }}
        />
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: 3.5,
              height: 3.5,
              borderRadius: 2,
              backgroundColor: stroke,
            }}
          />
        </View>
      </View>
    );
  }
  if (action === "shift") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 7,
            height: 3.5,
            borderTopLeftRadius: 2,
            borderTopRightRadius: 2,
            borderWidth: 1.5,
            borderBottomWidth: 0,
            borderColor: stroke,
          }}
        />
        <View
          style={{
            width: 16,
            height: 11.5,
            borderRadius: 3,
            borderWidth: 1.6,
            borderColor: stroke,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: 6,
              height: 1.5,
              borderRadius: 1,
              backgroundColor: stroke,
            }}
          />
        </View>
      </View>
    );
  }
  if (action === "todo") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 4,
          borderWidth: 1.6,
          borderColor: stroke,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 8,
            height: 4.5,
            borderLeftWidth: 1.8,
            borderBottomWidth: 1.8,
            borderColor: stroke,
            transform: [{ rotate: "-45deg" }, { translateY: -0.5 }],
          }}
        />
      </View>
    );
  }
  if (action === "countdown") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          justifyContent: "center",
          paddingLeft: 3,
        }}
      >
        <View
          style={{
            width: 12,
            height: 14,
            borderLeftWidth: 1.8,
            borderLeftColor: stroke,
          }}
        >
          <View
            style={{
              marginLeft: 1,
              width: 10,
              height: 8,
              borderWidth: 1.6,
              borderLeftWidth: 0,
              borderColor: stroke,
              borderTopRightRadius: 2,
              borderBottomRightRadius: 2,
            }}
          />
        </View>
      </View>
    );
  }
  if (action === "code") {
    return (
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 9,
          borderWidth: 1.6,
          borderColor: stroke,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 5,
            height: 5,
            borderLeftWidth: 1.6,
            borderBottomWidth: 1.6,
            borderColor: stroke,
            transform: [{ translateX: 1 }, { translateY: -1 }],
          }}
        />
      </View>
    );
  }
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 3.5,
        borderWidth: 1.6,
        borderColor: stroke,
        paddingHorizontal: 3,
        justifyContent: "space-evenly",
      }}
    >
      <View
        style={{ height: 1.5, backgroundColor: stroke, borderRadius: 1 }}
      />
      <View
        style={{
          height: 1.5,
          width: "72%",
          backgroundColor: stroke,
          borderRadius: 1,
        }}
      />
    </View>
  );
}

function FabPlusGlyph({ open }: { open: boolean }) {
  return (
    <View
      style={{
        width: 24,
        height: 24,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ rotate: open ? "45deg" : "0deg" }],
      }}
    >
      <View
        style={{
          position: "absolute",
          width: 22,
          height: 2.5,
          borderRadius: 1.25,
          backgroundColor: "#ffffff",
        }}
      />
      <View
        style={{
          position: "absolute",
          width: 2.5,
          height: 22,
          borderRadius: 1.25,
          backgroundColor: "#ffffff",
        }}
      />
    </View>
  );
}

export function FabQuickActions({
  open,
  fabBottom,
  onToggle,
  onClose,
  onSelect,
}: {
  open: boolean;
  fabBottom: number;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (kind: FabAction) => void;
}) {
  const isWeb = Platform.OS === "web";
  const fabBtnRef = useRef<ComponentRef<typeof Pressable>>(null);
  const optionRefs = useRef<(ComponentRef<typeof Pressable> | null)[]>([]);
  const onCloseRef = useRef(onClose);
  const closingBySelectRef = useRef(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || !isWeb || typeof document === "undefined") return;
    closingBySelectRef.current = false;
    const doc = document;
    const prevActive = doc.activeElement as unknown as WebFocusableNode | null;
    const isBodyOrRoot =
      !prevActive ||
      (prevActive as unknown) === doc.body ||
      (prevActive as unknown) === doc.documentElement;
    const fabNode = fabBtnRef.current as unknown as WebFocusableNode | null;

    let triggerEl: WebFocusableNode | null =
      fabNode && typeof fabNode.focus === "function"
        ? fabNode
        : isBodyOrRoot
          ? null
          : prevActive;

    if (!triggerEl && typeof doc.querySelectorAll === "function") {
      const candidates = Array.from(
        doc.querySelectorAll('[role="button"], button'),
      ) as unknown as WebFocusableNode[];
      triggerEl =
        candidates.find((el) => {
          const aria = el.getAttribute?.("aria-label")?.trim();
          const text = el.textContent?.trim();
          return (
            aria === "빠른 추가 열기" ||
            aria === "추가 메뉴 닫기" ||
            text === "+ 추가"
          );
        }) ?? null;
    }

    const firstOption = optionRefs.current[0] as unknown as WebFocusableNode | null;
    if (firstOption && typeof firstOption.focus === "function") {
      firstOption.focus();
    } else if (fabNode && typeof fabNode.focus === "function") {
      fabNode.focus();
    }

    const handleKeyDown = (rawEvent: Event) => {
      const ev = rawEvent as unknown as WebKeyDownEvent;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (ev.key === "Tab" && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
        const nodes = [
          ...FAB_MENU_ITEMS.map((_, idx) => optionRefs.current[idx]),
          fabBtnRef.current,
        ].filter((n): n is ComponentRef<typeof Pressable> =>
          Boolean(
            n &&
              typeof (n as unknown as WebFocusableNode).focus === "function",
          ),
        ) as unknown as WebFocusableNode[];
        if (!nodes.length) return;
        ev.preventDefault();
        const active = doc.activeElement as unknown as WebFocusableNode | null;
        const idx = active ? nodes.indexOf(active) : -1;
        const nextIdx = ev.shiftKey
          ? idx <= 0
            ? nodes.length - 1
            : idx - 1
          : idx === -1 || idx >= nodes.length - 1
            ? 0
            : idx + 1;
        const nextNode = nodes[nextIdx];
        nextNode.focus?.();
        nextNode.scrollIntoView?.({ block: "nearest" });
      }
    };

    doc.addEventListener("keydown", handleKeyDown);
    return () => {
      doc.removeEventListener("keydown", handleKeyDown);
      if (closingBySelectRef.current) return;
      const target = triggerEl ?? fabNode;
      if (
        target &&
        typeof target.focus === "function" &&
        (typeof doc.contains !== "function" ||
          doc.contains(target as unknown as Node)) &&
        (doc.activeElement as unknown) !== (target as unknown)
      ) {
        target.focus();
      }
    };
  }, [open, isWeb]);

  return (
    <>
      {open && (
        <View
          accessibilityViewIsModal
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 50,
              justifyContent: "flex-end",
              alignItems: "flex-end",
            },
          ]}
        >
          <Pressable
            accessibilityRole={isWeb ? undefined : "button"}
            accessibilityLabel="추가 메뉴 닫기"
            {...(isWeb
              ? ({ tabIndex: null, "aria-hidden": true } as object)
              : null)}
            onPress={() => {
              closingBySelectRef.current = false;
              onClose();
            }}
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "rgba(27, 27, 45, 0.18)" },
            ]}
          />
          <View
            accessibilityRole="menu"
            accessibilityLabel="빠른 추가 메뉴"
            style={
              {
                marginRight: 16,
                marginBottom: fabBottom + 60,
                minWidth: 164,
                borderRadius: 16,
                backgroundColor: c.surface,
                borderWidth: 1,
                borderColor: c.border,
                paddingVertical: 6,
                paddingHorizontal: 6,
                gap: 2,
                ...(Platform.OS === "web"
                  ? { boxShadow: "0 10px 28px rgba(27, 27, 45, 0.14)" }
                  : {
                      shadowColor: "#1b1b2d",
                      shadowOffset: { width: 0, height: 6 },
                      shadowOpacity: 0.14,
                      shadowRadius: 14,
                      elevation: 12,
                    }),
              } as unknown as object
            }
          >
            {FAB_MENU_ITEMS.map((menu, idx) => (
              <Pressable
                key={menu.action}
                ref={(node) => {
                  optionRefs.current[idx] = node;
                }}
                accessibilityRole="button"
                accessibilityLabel={menu.label}
                onFocus={isWeb ? () => setFocusedId(menu.action) : undefined}
                onBlur={
                  isWeb
                    ? () =>
                        setFocusedId((prev) =>
                          prev === menu.action ? null : prev,
                        )
                    : undefined
                }
                onPress={() => {
                  closingBySelectRef.current = true;
                  onSelect(menu.action);
                }}
                style={({ pressed }) => [
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingVertical: 9,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    backgroundColor: pressed ? c.accentSoft : "transparent",
                  },
                  isWeb && focusedId === menu.action
                    ? WEB_FOCUS_MENU_ITEM_STYLE
                    : null,
                ]}
              >
                <View
                  style={{
                    width: 20,
                    height: 20,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <MenuLineIcon action={menu.action} />
                </View>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: "600",
                    color: c.ink,
                  }}
                >
                  {menu.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <Pressable
        ref={fabBtnRef}
        accessibilityRole="button"
        accessibilityLabel={open ? "추가 메뉴 닫기" : "빠른 추가 열기"}
        accessibilityState={{ expanded: open }}
        onFocus={isWeb ? () => setFocusedId("__fab__") : undefined}
        onBlur={
          isWeb
            ? () =>
                setFocusedId((prev) => (prev === "__fab__" ? null : prev))
            : undefined
        }
        onPress={() => {
          if (open) {
            closingBySelectRef.current = false;
            onClose();
          } else {
            onToggle();
          }
        }}
        style={({ pressed }) => [
          {
            position: "absolute",
            right: 16,
            bottom: fabBottom,
            width: 52,
            height: 52,
            borderRadius: 26,
            backgroundColor: open ? c.ink : c.accent,
            alignItems: "center",
            justifyContent: "center",
            zIndex: 52,
            opacity: pressed ? 0.88 : 1,
          },
          isWeb && focusedId === "__fab__" ? WEB_FOCUS_FAB_STYLE : null,
        ]}
      >
        <FabPlusGlyph open={open} />
      </Pressable>
    </>
  );
}
