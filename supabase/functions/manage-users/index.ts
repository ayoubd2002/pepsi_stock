// Account management for the depot app. Only an active admin may call it,
// except "bootstrap", which creates the very first admin while there is none.
//
// Accounts sign in with a username; Supabase Auth needs an email, so the
// username is stored as <username>@users.depot.app (never used to send mail).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (error: string, status = 400) => json({ error }, status);

const USERNAME = /^[a-z0-9._-]{3,30}$/;
const emailOf = (u: string) => `${u}@users.depot.app`;
const okPassword = (p: unknown): p is string => typeof p === "string" && p.length >= 6 && p.length <= 72;

async function callerRole(req: Request): Promise<{ id: string; role: string } | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await admin.from("profiles").select("role, active").eq("id", data.user.id).maybeSingle();
  if (!p || !p.active) return null;
  return { id: data.user.id, role: p.role };
}

async function createAccount(b: Record<string, unknown>) {
  const username = String(b.username ?? "").trim().toLowerCase();
  const role = b.role === "admin" ? "admin" : "seller";
  if (!USERNAME.test(username)) return fail("اسم المستخدم: 3 إلى 30 حرفًا لاتينيًا صغيرًا أو أرقامًا (. _ - مسموحة)");
  if (!okPassword(b.password)) return fail("كلمة السر: 6 أحرف على الأقل");
  let workerId: string | null = null;
  let displayName = String(b.display_name ?? "").trim().slice(0, 80);
  if (role === "seller") {
    workerId = String(b.worker_id ?? "");
    const { data: w } = await admin.from("workers").select("id, name, kind, deleted").eq("id", workerId).maybeSingle();
    if (!w || w.deleted) return fail("اختر العامل");
    if (w.kind !== "seller") return fail("الحساب للبائعين فقط، والسائق لا يدخل التطبيق");
    const { data: taken } = await admin.from("profiles").select("id").eq("worker_id", workerId).maybeSingle();
    if (taken) return fail("لهذا البائع حساب من قبل");
    displayName = displayName || w.name;
  }
  const { data: exists } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (exists) return fail("اسم المستخدم مستعمل");
  const { data, error } = await admin.auth.admin.createUser({
    email: emailOf(username), password: b.password as string, email_confirm: true,
    user_metadata: { username },
  });
  if (error || !data.user) return fail(error?.message ?? "تعذّر إنشاء الحساب", 500);
  const { error: e2 } = await admin.from("profiles").insert({
    id: data.user.id, username, role, worker_id: workerId, display_name: displayName || username,
  });
  if (e2) {
    await admin.auth.admin.deleteUser(data.user.id);
    return fail(e2.message, 500);
  }
  return json({ ok: true, id: data.user.id });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("POST only", 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fail("bad json"); }
  const action = String(b.action ?? "");

  if (action === "bootstrap") {
    const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
    if ((count ?? 0) > 0) return fail("يوجد أدمين من قبل", 403);
    return createAccount({ ...b, role: "admin" });
  }

  const caller = await callerRole(req);
  if (!caller) return fail("سجّل الدخول من جديد", 401);

  if (action === "change_own_password") {
    if (!okPassword(b.password)) return fail("كلمة السر: 6 أحرف على الأقل");
    const { error } = await admin.auth.admin.updateUserById(caller.id, { password: b.password as string });
    return error ? fail(error.message, 500) : json({ ok: true });
  }

  if (caller.role !== "admin") return fail("هذه العملية للأدمين فقط", 403);

  switch (action) {
    case "create":
      return createAccount(b);
    case "set_password": {
      if (!okPassword(b.password)) return fail("كلمة السر: 6 أحرف على الأقل");
      const { error } = await admin.auth.admin.updateUserById(String(b.id), { password: b.password as string });
      return error ? fail(error.message, 500) : json({ ok: true });
    }
    case "set_active": {
      const id = String(b.id);
      if (id === caller.id) return fail("لا يمكنك تعطيل حسابك");
      const active = b.active === true;
      const { error } = await admin.from("profiles").update({ active }).eq("id", id);
      if (error) return fail(error.message, 500);
      // disabled: sign them out everywhere (ban until re-enabled)
      await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
      return json({ ok: true });
    }
    default:
      return fail("unknown action");
  }
});
