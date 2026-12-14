import {
  createRemoteJWKSet,
  importPKCS8,
  jwtVerify,
  SignJWT,
} from "npm:jose@6";
import { context, endpoint } from "../_shared/auth.ts";
const jwks = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
endpoint(async (req) => {
  const { db, user } = await context(req),
    { code } = await req.json();
  if (typeof code !== "string" || !code)
    return new Response("Apple 계정 재인증 필요", { status: 400 });
  const client = Deno.env.get("APPLE_CLIENT_ID")!;
  const secret = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: Deno.env.get("APPLE_KEY_ID") })
    .setIssuer(Deno.env.get("APPLE_TEAM_ID")!)
    .setAudience("https://appleid.apple.com")
    .setSubject(client)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(
      await importPKCS8(
        Deno.env.get("APPLE_PRIVATE_KEY")!.replaceAll("\\n", "\n"),
        "ES256",
      ),
    );
  const params = { client_id: client, client_secret: secret };
  const tokens = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    body: new URLSearchParams({
      ...params,
      code,
      grant_type: "authorization_code",
    }),
  });
  if (!tokens.ok) return new Response("다시 인증해 주세요.", { status: 400 });
  const t = await tokens.json();
  const { payload } = await jwtVerify(t.id_token, jwks, {
    issuer: "https://appleid.apple.com",
    audience: client,
  });
  if (
    !user.identities?.some(
      (i) => i.provider === "apple" && i.identity_data?.sub === payload.sub,
    )
  )
    return new Response("계정이 일치하지 않습니다.", { status: 403 });
  const revoke = await fetch("https://appleid.apple.com/auth/revoke", {
    method: "POST",
    body: new URLSearchParams({
      ...params,
      token: t.refresh_token,
      token_type_hint: "refresh_token",
    }),
  });
  if (!revoke.ok) throw Error();
  const result = await db.auth.admin.deleteUser(user.id);
  if (result.error) throw result.error;
  return Response.json({ deleted: true });
});
