import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { requireAdmin } from "../auth";
import { infinitePayEnabled } from "../infinitepay";
import { JP_DEFAULTS, type JpConfig } from "./pricing";

/**
 * Acesso às tabelas do MLPB Japão (veja prisma/jp-rls.sql).
 * - Cada transação diz ao banco quem está logado; a segurança por linha só devolve as linhas dessa pessoa.
 * - O cliente roda com o papel jp_client: sem acesso às tabelas, só às views jp_client_* e às funções jp_client_*.
 *   Assim custo, ienes, câmbio, taxas, percentual e lucro nunca chegam a uma consulta do cliente.
 */
export type Tx = Prisma.TransactionClient;

let guard: { at: number; views: boolean; role: boolean } | null = null;

/** O banco tem as views do cliente? Dá para trocar para o papel jp_client? (conferido a cada 5 min) */
export async function jpDbGuard() {
  if (guard && Date.now() - guard.at < 5 * 60_000) return guard;
  try {
    const [r] = await db.$queryRaw<{ views: boolean; fn: boolean }[]>`
      SELECT to_regclass('public.jp_client_item') IS NOT NULL AND to_regclass('public.jp_client_request') IS NOT NULL AND to_regclass('public.jp_client_package') IS NOT NULL AS views,
             to_regprocedure('jp_client_role_ok()') IS NOT NULL AS fn`;
    let role = false;
    if (r.fn) [{ role }] = await db.$queryRaw<{ role: boolean }[]>`SELECT jp_client_role_ok() AS role`;
    guard = { at: Date.now(), views: r.views, role };
  } catch {
    guard = { at: Date.now(), views: false, role: false };
  }
  return guard;
}

async function scoped<T>(userId: string, admin: boolean, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const g = admin ? null : await jpDbGuard();
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('jp.user_id', ${userId}, true), set_config('jp.admin', ${admin ? "1" : "0"}, true)`;
      if (g?.role) await tx.$executeRawUnsafe("SET LOCAL ROLE jp_client");
      return fn(tx);
    },
    { timeout: 20_000, maxWait: 10_000 },
  );
}

/** Como cliente: só as próprias linhas, e só pelas views públicas. */
export function asCustomer<T>(userId: string, fn: (tx: Tx) => Promise<T>) {
  return scoped(userId, false, fn);
}

/** Como o próprio sistema (ex.: webhook de pagamento já conferido na InfinitePay). Só use no servidor, depois de validar. */
export function asSystem<T>(fn: (tx: Tx) => Promise<T>) {
  return scoped("system", true, fn);
}

/** Como administrador (confere o login de admin antes). */
export async function asAdmin<T>(fn: (tx: Tx) => Promise<T>) {
  const admin = await requireAdmin();
  return scoped(admin.id, true, fn);
}

const CONFIG_KEY = "jpConfig";

/** Configurações de preço (só servidor/admin). */
export async function getJpConfig(): Promise<JpConfig> {
  try {
    const row = await db.setting.findUnique({ where: { key: CONFIG_KEY } });
    return row ? { ...JP_DEFAULTS, ...JSON.parse(row.value) } : { ...JP_DEFAULTS };
  } catch {
    return { ...JP_DEFAULTS };
  }
}

/** O que o cliente pode saber da configuração. */
export async function getJpPublicConfig() {
  const c = await getJpConfig();
  return { pixKey: c.pixKey, motoArea: c.motoArea, sellerName: c.sellerName, sellerDoc: c.sellerDoc, sellerAddress: c.sellerAddress, sellerEmail: c.sellerEmail, cardOn: c.cardOn && infinitePayEnabled(), cardFeePct: c.cardFeePct };
}

export async function saveJpConfig(cfg: JpConfig) {
  await requireAdmin();
  const value = JSON.stringify(cfg);
  await db.setting.upsert({ where: { key: CONFIG_KEY }, create: { key: CONFIG_KEY, value }, update: { value } });
}

/** O que falta no cadastro para usar o serviço: CPF, WhatsApp, endereço completo e os dois aceites. */
export function jpProfileMissing(u: { name: string; phone: string; cpf: string; cep: string; street: string; number: string; neighborhood: string; city: string; state: string }, accepted: boolean): string[] {
  const miss: string[] = [];
  if (u.name.trim().split(/\s+/).length < 2) miss.push("nome completo");
  if (u.cpf.replace(/\D/g, "").length !== 11) miss.push("CPF");
  if (u.phone.replace(/\D/g, "").length < 10) miss.push("WhatsApp");
  if (u.cep.replace(/\D/g, "").length !== 8 || !u.street || !u.number || !u.neighborhood || !u.city || u.state.length !== 2) miss.push("endereço completo");
  if (!accepted) miss.push("aceite dos termos");
  return miss;
}
