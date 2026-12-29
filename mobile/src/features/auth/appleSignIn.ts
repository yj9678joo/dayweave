import * as Apple from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { backend } from "../../shared/backend";

export async function appleCredential() {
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
