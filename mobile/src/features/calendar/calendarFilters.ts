import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export type FilterKey = "나" | "너" | "우리";
export type FilterState = Record<FilterKey, boolean>;

export const DEFAULT_FILTERS: FilterState = {
  나: true,
  너: true,
  우리: true,
};

function storageKey(owner: string) {
  const safe = owner.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `dayweave.filters.${safe}`;
}

function parseFilters(raw: string | null): FilterState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FilterState>;
    const next: FilterState = {
      나: parsed.나 !== false,
      너: parsed.너 !== false,
      우리: parsed.우리 !== false,
    };
    if (!next.나 && !next.너 && !next.우리) return DEFAULT_FILTERS;
    return next;
  } catch {
    return null;
  }
}

export async function loadSavedFilters(owner: string): Promise<FilterState> {
  const key = storageKey(owner);
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage === "undefined") return DEFAULT_FILTERS;
      return parseFilters(localStorage.getItem(key)) ?? DEFAULT_FILTERS;
    }
    const raw = await SecureStore.getItemAsync(key);
    return parseFilters(raw) ?? DEFAULT_FILTERS;
  } catch {
    return DEFAULT_FILTERS;
  }
}

export async function persistFilters(
  owner: string,
  filters: FilterState,
): Promise<void> {
  const key = storageKey(owner);
  const payload = JSON.stringify(filters);
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(key, payload);
      }
      return;
    }
    await SecureStore.setItemAsync(key, payload);
  } catch {
    // Ignore storage quota or secure enclave errors smoothly
  }
}

export function summarizeFilters(filters: FilterState): string {
  const active = (["나", "너", "우리"] as const).filter((k) => filters[k]);
  if (active.length === 3) return "나 · 너 · 우리";
  return active.join(" · ");
}
