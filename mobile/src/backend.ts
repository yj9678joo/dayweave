import "react-native-url-polyfill/auto";
import { Platform } from "react-native";
import { createClient, processLock } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import * as Apple from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const storage =
  Platform.OS === "web"
    ? {
        getItem: async (k: string) =>
          typeof localStorage === "undefined" ? null : localStorage.getItem(k),
        setItem: async (k: string, v: string) => {
          if (typeof localStorage !== "undefined") localStorage.setItem(k, v);
        },
        removeItem: async (k: string) => {
          if (typeof localStorage !== "undefined") localStorage.removeItem(k);
        },
      }
    : {
        getItem: SecureStore.getItemAsync,
        setItem: SecureStore.setItemAsync,
        removeItem: SecureStore.deleteItemAsync,
      };
export const backend =
  url && key
    ? createClient(url, key, {
        auth: {
          storage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
          lock: processLock,
        },
      })
    : null;
export async function appleCredential() {
  if (Platform.OS !== "ios" || !(await Apple.isAvailableAsync()))
    throw Error("Apple 로그인은 iOS에서만 지원됩니다.");
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    nonce,
  );
  const credential = await Apple.signInAsync({ nonce: hashed });
  if (!credential.identityToken)
    throw Error("Apple 인증을 완료하지 못했습니다.");
  return { credential, nonce };
}
export async function signIn() {
  if (!backend) throw Error("서버 설정이 필요합니다.");
  const { credential, nonce } = await appleCredential();
  const { error } = await backend.auth.signInWithIdToken({
    provider: "apple",
    token: credential.identityToken!,
    nonce,
  });
  if (error) throw error;
}
