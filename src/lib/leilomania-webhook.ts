import "server-only";
import { randomBytes, timingSafeEqual } from "crypto";
import { db } from "./db";

// Avisos que a Leilomania (House of Cards) manda para o nosso endereço a cada evento dos leilões da loja.
export const LM_EVENT_TYPES = [
  { key: "bid", label: "💰 Lances / votos nas enquetes" },
  { key: "sold", label: "🏆 Carta arrematada" },
  { key: "starting", label: "📢 Leilão começou" },
  { key: "nextItem", label: "➡️ Próxima carta (leilão de lance)" },
] as const;

export type LmHookConfig = { key: string; types: string[]; tagEveryone: boolean };
const DEFAULT: LmHookConfig = { key: "", types: ["bid", "sold", "reminder", "starting", "nextItem"], tagEveryone: true };

export async function getLmHookConfig(): Promise<LmHookConfig> {
  const s = await db.setting.findUnique({ where: { key: "lmWebhook" } });
  let c: Partial<LmHookConfig> = {};
  try { c = JSON.parse(s?.value || "{}"); } catch {}
  return { ...DEFAULT, ...c };
}

export async function saveLmHookConfig(c: LmHookConfig) {
  const value = JSON.stringify(c);
  await db.setting.upsert({ where: { key: "lmWebhook" }, create: { key: "lmWebhook", value }, update: { value } });
}

/** Gera (ou troca) a chave secreta que a Leilomania manda no cabeçalho X-Api-Key. */
export async function newLmHookKey() {
  const c = await getLmHookConfig();
  c.key = randomBytes(18).toString("base64url");
  await saveLmHookConfig(c);
  return c.key;
}

export type LmHookEvent = { at: string; type: string; status: "enviado" | "ignorado" | "erro"; detail: string };

/** Guarda os últimos 20 avisos recebidos da Leilomania (o que chegou e o que o bot fez), para conferir no painel. */
export async function recordLmHook(e: Omit<LmHookEvent, "at">) {
  const at = new Date().toISOString();
  await db.setting.upsert({ where: { key: "lmWebhookLastAt" }, create: { key: "lmWebhookLastAt", value: at }, update: { value: at } });
  const row = await db.setting.findUnique({ where: { key: "lmWebhookRecent" } });
  let list: LmHookEvent[] = [];
  try { list = JSON.parse(row?.value || "[]"); } catch {}
  list = [{ at, ...e }, ...list].slice(0, 20);
  const value = JSON.stringify(list);
  await db.setting.upsert({ where: { key: "lmWebhookRecent" }, create: { key: "lmWebhookRecent", value }, update: { value } });
}

export async function getLmHookRecent(): Promise<LmHookEvent[]> {
  const row = await db.setting.findUnique({ where: { key: "lmWebhookRecent" } });
  try { return JSON.parse(row?.value || "[]"); } catch { return []; }
}

export function keyMatches(expected: string, got: string) {
  const a = Buffer.from(expected), b = Buffer.from(got);
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
