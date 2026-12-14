import { createClient } from "npm:@supabase/supabase-js@2";
export async function context(request: Request) {
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const token = request.headers.get("Authorization")?.replace(/^Bearer /i, "");
  if (!token) throw new Response("로그인이 필요합니다.", { status: 401 });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user)
    throw new Response("로그인이 만료되었습니다.", { status: 401 });
  return { db, user: data.user };
}
export function endpoint(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method !== "POST") return new Response(null, { status: 405 });
    try {
      return await handler(req);
    } catch (e) {
      return e instanceof Response
        ? e
        : new Response("처리하지 못했습니다.", { status: 502 });
    }
  });
}
