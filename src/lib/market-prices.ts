import "server-only";
import { db } from "./db";

// Preço de mercado (MYP Cards) das cartas do estoque, para sugerir ajuste de preço.
// A MYP permite 10 consultas/min sem chave (60 com MYP_API_KEY), então o cron busca aos poucos:
// algumas cartas por minuto, e cada carta é conferida de novo depois de 7 dias.

export type MarketConfig = { factor: number; round: "none" | "int" | "90"; minDiff: number };
const DEFAULT: MarketConfig = { factor: 100, round: "none", minDiff: 10 };
const STALE_DAYS = 7;

/** Quanto do preço de mercado (que é de carta NM) vale cada estado. */
export const CONDITION_FACTOR: Record<string, number> = { M: 1, NM: 1, SP: 0.85, MP: 0.7, HP: 0.5, DMG: 0.3 };

export async function getMarketConfig(): Promise<MarketConfig> {
  const row = await db.setting.findUnique({ where: { key: "marketConfig" } });
  try {
    return { ...DEFAULT, ...(row ? JSON.parse(row.value) : {}) };
  } catch {
    return DEFAULT;
  }
}

export async function saveMarketConfig(c: MarketConfig) {
  const value = JSON.stringify(c);
  await db.setting.upsert({ where: { key: "marketConfig" }, create: { key: "marketConfig", value }, update: { value } });
}

/** Cartas que precisam de (nova) consulta: nunca vistas, antigas, ou antes do "buscar de novo agora". */
async function staleBefore() {
  const force = (await db.setting.findUnique({ where: { key: "marketForce" } }))?.value;
  const week = Date.now() - STALE_DAYS * 86400_000;
  return new Date(Math.max(week, force ? Number(new Date(force)) : 0));
}

export async function marketPending() {
  const cards = await db.card.findMany({ where: { kind: "CARTA", active: true, stock: { gt: 0 } }, select: { id: true } });
  const before = await staleBefore();
  const fresh = await db.cardMarket.count({ where: { cardId: { in: cards.map((c) => c.id) }, checkedAt: { gte: before } } });
  return { total: cards.length, pending: cards.length - fresh };
}

export function suggest(marketCents: number, condition: string, c: MarketConfig) {
  let v = (marketCents * (CONDITION_FACTOR[condition] ?? 1) * c.factor) / 100 / 100; // em reais
  if (c.round === "int") v = Math.max(1, Math.round(v));
  else if (c.round === "90") v = Math.max(0.9, Math.floor(v) + 0.9);
  return Math.max(1, Math.round(v * 100));
}

const numKey = (n: string) => (n.match(/(\d+)/)?.[1] ?? n).replace(/^0+/, "");

/** Chamado pelo cron a cada minuto: consulta algumas cartas na MYP. */
export async function marketTick() {
  const perMinute = process.env.MYP_API_KEY ? 30 : 6; // deixa folga para as buscas do painel
  const before = await staleBefore();
  const cards = await db.card.findMany({
    where: { kind: "CARTA", active: true, stock: { gt: 0 } },
    select: { id: true, name: true, number: true, language: true, finish: true },
    orderBy: { createdAt: "desc" },
  });
  if (!cards.length) return;
  const checked = new Map((await db.cardMarket.findMany({ where: { cardId: { in: cards.map((c) => c.id) } }, select: { cardId: true, checkedAt: true } })).map((m) => [m.cardId, m.checkedAt]));
  const todo = cards.filter((c) => !checked.has(c.id) || checked.get(c.id)! < before);
  if (!todo.length) return;

  const { mypSearch, mypPrice } = await import("./myp");
  // uma consulta por nome (várias cartas com o mesmo nome aproveitam a mesma resposta)
  const names = [...new Set(todo.map((c) => c.name.trim()))].slice(0, perMinute);
  for (const name of names) {
    let list: Awaited<ReturnType<typeof mypSearch>> | null = null;
    let err = "";
    try {
      list = await mypSearch(name);
    } catch (e) {
      err = e instanceof Error ? e.message : String(e);
      if (/limite/.test(err)) return; // estourou o limite: continua no próximo minuto
    }
    for (const card of todo.filter((c) => c.name.trim() === name)) {
      let cents: number | null = null;
      let basis = "";
      let link = "";
      let error = err;
      if (list) {
        const k = numKey(card.number);
        const same = card.number ? list.filter((m) => numKey(m.number) === k) : list.length === 1 ? list : [];
        const hit = same[0];
        if (!list.length) error = "a MYP não encontrou carta com esse nome";
        else if (!hit) error = card.number ? `a MYP não tem o número ${card.number} com esse nome` : "vários resultados — falta o número da carta";
        else {
          const p = mypPrice(hit, card.language, card.finish);
          link = hit.link;
          if (p) {
            cents = p.cents;
            basis = p.basis;
          } else error = "sem anúncios à venda na MYP agora";
        }
      }
      const data = { cents, basis, link, error, checkedAt: new Date() };
      await db.cardMarket.upsert({ where: { cardId: card.id }, create: { cardId: card.id, ...data }, update: data });
    }
  }
}
