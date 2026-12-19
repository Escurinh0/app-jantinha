import * as webpush from "@negrel/webpush";

const PROJECT_URL = Deno.env.get("SUPABASE_URL") ?? "https://odgcoizzjokqysccddxb.supabase.co";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ALLOWED_ORIGINS = new Set([
  "https://escurinh0.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);
const ICON = "https://escurinh0.github.io/app-jantinha/assets/icon-192.png?v=logo2";
const ALERT_OPTIONS = { vibrate: [400, 150, 400, 150, 400], silent: false, renotify: true };

type SubscriptionRow = {
  id: string; user_id: string; role: "admin" | "waiter" | "kitchen"; endpoint: string;
  p256dh: string; auth: string; notify_kitchen: boolean; notify_waiter: boolean; sector_filter: string;
};
type OrderRow = { id: string; table_number: number; items: Array<Record<string, unknown>>; status: string };

function corsHeaders(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-push-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function response(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" },
  });
}

function b64urlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function bytesToB64url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function constantTimeEqual(left: string, right: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const aa = new Uint8Array(a), bb = new Uint8Array(b);
  let difference = 0;
  for (let index = 0; index < aa.length; index++) difference |= aa[index] ^ bb[index];
  return difference === 0 && left.length > 0 && left.length === right.length;
}

function normalize(value: unknown): string {
  return String(value ?? "").trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function matchesSector(item: Record<string, unknown>, sector: string, menuSectors: Map<string, string>): boolean {
  if (sector === "Todos") return true;
  let raw = String(item.sector ?? "").trim();
  if (!raw && item.id != null) raw = menuSectors.get(String(item.id)) ?? "";
  const key = normalize(raw);
  if (!key) return true;
  if (sector === "Churrasqueira") return key.includes("churras") || key.includes("espet") || key.includes("brasa");
  if (sector === "Cozinha") return key.includes("cozinha") || key.includes("jantinha");
  if (sector === "Bebidas") return key.includes("bebida") || key.includes("bar") || key.includes("copa") || key.includes("refri");
  return false;
}

function summarize(items: Array<Record<string, unknown>>): string {
  const lines = items.map((item) => `${Number(item.qty) || 1}x ${String(item.name || "Item")}`);
  return lines.length > 2 ? `${lines.slice(0, 2).join(", ")} +${lines.length - 2} itens` : lines.join(", ") || "Itens do pedido";
}

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  if (!SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY não está configurada na Edge Function.");
  return await fetch(`${PROJECT_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function getVapidServer(): Promise<webpush.ApplicationServer> {
  const publicRaw = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
  const privateRaw = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  const contactInformation = Deno.env.get("VAPID_SUBJECT") ?? "";
  if (!publicRaw || !privateRaw || !contactInformation) throw new Error("Configure VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT nos Secrets da Edge Function.");
  const publicPoint = b64urlToBytes(publicRaw);
  if (publicPoint.length !== 65 || publicPoint[0] !== 4) throw new Error("VAPID_PUBLIC_KEY deve ser a chave pública P-256 em base64url.");
  const x = bytesToB64url(publicPoint.slice(1, 33));
  const y = bytesToB64url(publicPoint.slice(33, 65));
  const vapidKeys = await webpush.importVapidKeys({
    publicKey: { kty: "EC", crv: "P-256", x, y, ext: true, key_ops: ["verify"] },
    privateKey: { kty: "EC", crv: "P-256", x, y, d: privateRaw, ext: true, key_ops: ["sign"] },
  });
  return await webpush.ApplicationServer.new({ contactInformation, vapidKeys });
}

async function sendOne(server: webpush.ApplicationServer, subscription: SubscriptionRow, payload: Record<string, unknown>): Promise<{ ok: boolean; gone?: boolean; error?: string }> {
  try {
    await server.subscribe({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } })
      .pushTextMessage(JSON.stringify(payload), { ttl: 3600, urgency: webpush.Urgency.High });
    return { ok: true };
  } catch (error) {
    const gone = error instanceof webpush.PushMessageError && error.isGone();
    return { ok: false, gone, error: error instanceof Error ? error.message : String(error) };
  }
}

async function removeExpired(rows: SubscriptionRow[]): Promise<void> {
  if (!rows.length) return;
  const ids = rows.map((row) => row.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return;
  const query = new URLSearchParams({ id: `in.(${ids.join(",")})` });
  await rest(`push_subscriptions?${query.toString()}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}

async function subscriptionsForWebhook(): Promise<SubscriptionRow[]> {
  const query = new URLSearchParams({
    select: "id,user_id,role,endpoint,p256dh,auth,notify_kitchen,notify_waiter,sector_filter",
    or: "(notify_kitchen.eq.true,notify_waiter.eq.true)",
  });
  const result = await rest(`push_subscriptions?${query.toString()}`);
  if (!result.ok) throw new Error(`Falha ao ler inscrições Push (${result.status}).`);
  return await result.json() as SubscriptionRow[];
}

async function sendForOrder(record: OrderRow, type: string, oldRecord: Partial<OrderRow> | null): Promise<{ sent: number; failed: number; removed: number }> {
  const rows = await subscriptionsForWebhook();
  const menuResponse = await rest("menu?select=id,sector");
  if (!menuResponse.ok) throw new Error(`Falha ao consultar setores do cardápio (${menuResponse.status}).`);
  const menuRows = await menuResponse.json() as Array<{ id: string; sector: string }>;
  const menuSectors = new Map(menuRows.map((item) => [String(item.id), String(item.sector ?? "")]));
  const items = Array.isArray(record.items) ? record.items : [];
  const isNew = type === "INSERT" && record.status === "Novo";
  const isReady = type === "UPDATE" && oldRecord?.status !== record.status && record.status === "Pronto";
  if (!isNew && !isReady) return { sent: 0, failed: 0, removed: 0 };
  const matching: Array<{ row: SubscriptionRow; panel: "kitchen" | "waiter"; payload: Record<string, unknown> }> = [];
  const title = `${isReady ? "Pedido pronto" : "Novo pedido"} — Mesa ${record.table_number}`;
  const body = summarize(items);
  for (const row of rows) {
    if (isReady) {
      if (row.notify_waiter) matching.push({ row, panel: "waiter", payload: { title, body, url: "./garcom.html", tag: `order-ready-${record.id}` } });
      continue;
    }
    const kitchenMatch = row.notify_kitchen && items.some((item) => matchesSector(item, row.sector_filter || "Todos", menuSectors));
    if (kitchenMatch) matching.push({ row, panel: "kitchen", payload: { title, body, url: "./cozinha.html", tag: `order-new-kitchen-${record.id}` } });
    else if (row.notify_waiter) matching.push({ row, panel: "waiter", payload: { title, body, url: "./garcom.html", tag: `order-new-waiter-${record.id}` } });
  }
  const server = await getVapidServer();
  let sent = 0, failed = 0;
  const expired: SubscriptionRow[] = [];
  for (const { row, payload } of matching) {
    const result = await sendOne(server, row, {
      ...payload, icon: ICON, badge: ICON, ...ALERT_OPTIONS,
      data: { url: payload.url },
    });
    if (result.ok) sent++;
    else { failed++; if (result.gone) expired.push(row); }
  }
  await removeExpired(expired);
  return { sent, failed, removed: expired.length };
}

async function handleTest(body: Record<string, unknown>, authorization: string | null): Promise<Record<string, unknown>> {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return { status: 401, body: { ok: false, error: "JWT de sessão ausente." } };
  const authResponse = await fetch(`${PROJECT_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!authResponse.ok) return { status: 401, body: { ok: false, error: "JWT inválido ou sessão expirada." } };
  const user = await authResponse.json() as { id?: string };
  if (!user.id) return { status: 401, body: { ok: false, error: "Usuário autenticado não identificado." } };
  const panel = body.panel;
  if (panel !== "kitchen" && panel !== "waiter") return { status: 400, body: { ok: false, error: "Painel de teste inválido." } };
  const roleResponse = await rest(`staff_roles?user_id=eq.${encodeURIComponent(user.id)}&select=role`);
  if (!roleResponse.ok) return { status: 500, body: { ok: false, error: "Falha ao validar o papel da equipe." } };
  const roles = await roleResponse.json() as Array<{ role: string }>;
  const role = roles[0]?.role;
  if (!role || (panel === "kitchen" && !["admin", "kitchen"].includes(role)) || (panel === "waiter" && !["admin", "waiter"].includes(role))) {
    return { status: 403, body: { ok: false, error: "Papel sem permissão para testar este painel." } };
  }
  const filter = new URLSearchParams({
    user_id: `eq.${user.id}`,
    [panel === "kitchen" ? "notify_kitchen" : "notify_waiter"]: "eq.true",
    select: "id,user_id,role,endpoint,p256dh,auth,notify_kitchen,notify_waiter,sector_filter",
  });
  if (typeof body.endpoint === "string" && body.endpoint) filter.set("endpoint", `eq.${body.endpoint}`);
  const subResponse = await rest(`push_subscriptions?${filter.toString()}`);
  if (!subResponse.ok) return { status: 500, body: { ok: false, error: "Falha ao consultar sua inscrição Push." } };
  const rows = await subResponse.json() as SubscriptionRow[];
  if (!rows.length) return { status: 200, body: { ok: false, sent: 0, failed: 0, error: "Nenhuma inscrição ativa para este painel. Ative as notificações novamente." } };
  const server = await getVapidServer();
  let sent = 0, failed = 0;
  const expired: SubscriptionRow[] = [];
  for (const row of rows) {
    const title = `Teste de alertas — ${panel === "kitchen" ? "Cozinha" : "Garçom"}`;
    const url = panel === "kitchen" ? "./cozinha.html" : "./garcom.html";
    const result = await sendOne(server, row, {
      title, body: "Web Push chegou ao serviço de notificações.", url,
      tag: `webpush-test-${panel}-${Date.now()}`, icon: ICON, badge: ICON,
      ...ALERT_OPTIONS, data: { url },
    });
    if (result.ok) sent++;
    else { failed++; if (result.gone) expired.push(row); }
  }
  await removeExpired(expired);
  return { status: 200, body: { ok: sent > 0, sent, failed, removed: expired.length } };
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  try {
    if (origin && !ALLOWED_ORIGINS.has(origin)) return response({ ok: false, error: "Origem não permitida." }, 403, origin);
    if (request.method !== "POST") return response({ ok: false, error: "Método não permitido." }, 405, origin);
    if (!SERVICE_ROLE_KEY) return response({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY não está configurada." }, 500, origin);
    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return response({ ok: false, error: "JSON inválido." }, 400, origin); }

    if (body.action === "test") {
      const result = await handleTest(body, request.headers.get("authorization"));
      return response(result.body, Number(result.status), origin);
    }

    const expectedSecret = Deno.env.get("PUSH_WEBHOOK_SECRET") ?? "";
    const suppliedSecret = request.headers.get("x-push-secret") ?? "";
    if (!expectedSecret || !await constantTimeEqual(suppliedSecret, expectedSecret)) {
      return response({ ok: false, error: "Webhook não autorizado." }, 401, origin);
    }
    const record = body.record as OrderRow | undefined;
    if (!record?.id || !Array.isArray(record.items)) return response({ ok: false, error: "Registro do pedido inválido." }, 400, origin);
    const result = await sendForOrder(record, String(body.type ?? ""), (body.old_record as Partial<OrderRow>) ?? null);
    return response({ ok: true, ...result }, 200, origin);
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    console.error("send-order-push handler error", errorName);
    return response({ ok: false, error: "Falha interna ao processar Web Push.", errorName }, 500, origin);
  }
});
