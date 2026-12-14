import { useEffect } from "react";
import { Platform } from "react-native";
import { Stack } from "expo-router";
import { WebAppFrame, c } from "../ui";

export default function Layout() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    document.documentElement.style.backgroundColor = c.backdrop;
    document.body.style.backgroundColor = c.backdrop;
    document.body.style.margin = "0";
    document.body.style.overflowX = "hidden";
  }, []);

  return (
    <WebAppFrame>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.paper },
        }}
      />
    </WebAppFrame>
  );
}
