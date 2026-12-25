import "server-only";
import { db } from "../db";
import { phoneKey } from "../phone";
import { dexFromName, normalizeCardName, pokemonName } from "./match";

// Pokédex MLPB: cada Pokémon diferente comprado (pedido pago no site ou arremate pago nos leilões
// do site e do grupo) dentro do período do evento marca um ✅. Medalhas em 25/50/75/100% dão pontos.

export type Prize = { place: number; text: string; creditCents?: number; frete?: number };
export type Medal = { pct: number; points: number };
const parse = <T,>(s: string, fb: T): T => { try { return JSON.parse(s) as T; } catch { return fb; } };
export const prizesOf = (e: { prizesJson: string }) => parse<Prize[]>(e.prizesJson, []);
export const medalsOf = (e: { medalsJson: string }) => parse<Medal[]>(e.medalsJson, []).sort((a, b) => a.pct - b.pct);
export const totalOf = (e: { dexFrom: number; dexTo: number }) => e.dexTo - e.dexFrom + 1;
export const medalTarget = (e: { dexFrom: number; dexTo: number }, pct: number) => Math.ceil((totalOf(e) * pct) / 100);

export async function aliases(): Promise<Record<string, number[]>> {
  const s = await db.setting.findUnique({ where: { key: "dexAliases" } });
  return parse<Record<string, number[]>>(s?.value ?? "{}", {});
}

/** Evento em andamento (ou o mais recente), respeitando o modo teste. */
export async function currentEvent(isAdmin: boolean) {
  const now = new Date();
  const where = isAdmin ? {} : { public: true };
  return (
    (await db.dexEvent.findFirst({ where: { ...where, startsAt: { lte: now }, endsAt: { gte: now } }, orderBy: { startsAt: "desc" } })) ??
    (await db.dexEvent.findFirst({ where: { ...where, startsAt: { gt: now } }, orderBy: { startsAt: "asc" } })) ??
    (await db.dexEvent.findFirst({ where, orderBy: { endsAt: "desc" } }))
  );
}

type Purchase = { participant: string; name: string; names: string[]; source: string; at: Date };

/** Compras e arremates pagos no período do evento. */
async function purchasesIn(from: Date, to: Date): Promise<Purchase[]> {
  const out: Purchase[] = [];
  const orders = await db.order.findMany({
    where: { paidAt: { gte: from, lte: to }, status: { in: ["PAGO", "ACUMULANDO", "ENVIADO"] } },
    include: { items: true, user: { select: { name: true, phone: true } } },
  });
  for (const o of orders) if (o.user.phone) out.push({ participant: phoneKey(o.user.phone), name: o.user.name, names: o.items.map((i) => i.name), source: `pedido #${o.code}`, at: o.paidAt! });
  const invoices = await db.invoice.findMany({ where: { paidAt: { gte: from, lte: to }, status: "PAGO" } });
  for (const inv of invoices) {
    const items = parse<{ title: string }[]>(inv.itemsJson, []);
    out.push({ participant: phoneKey(inv.phone), name: inv.name, names: items.map((i) => i.title), source: `invoice #${inv.code}`, at: inv.paidAt! });
  }
  // compras de fora (Leilomania, Cartinha.gg…) lançadas no painel
  const ext = await db.externalPurchase.findMany({ where: { at: { gte: from, lte: to } } });
  const label: Record<string, string> = { LEILOMANIA: "Leilomania", CARTINHA: "Cartinha.gg", OUTRO: "compra de fora" };
  for (const x of ext) out.push({ participant: x.phone, name: x.name, names: parse<string[]>(x.itemsJson, []), source: label[x.source] ?? x.source, at: x.at });
  return out;
}

/** Lança uma compra feita fora do site (conta na Pokédex). */
export async function addExternalPurchase(input: { phone: string; name: string; source: string; cards: string[]; at?: Date }) {
  const cards = input.cards.map((c) => c.trim()).filter(Boolean).slice(0, 200);
  if (!cards.length) return null;
  return db.externalPurchase.create({ data: { phone: phoneKey(input.phone), name: input.name.trim(), source: input.source, itemsJson: JSON.stringify(cards), at: input.at ?? new Date() } });
}

/** Recalcula o evento: marca os Pokémon novos de cada pessoa e entrega as medalhas. Idempotente. */
export async function recomputeEvent(eventId: string) {
  const e = await db.dexEvent.findUnique({ where: { id: eventId } });
  if (!e) return { added: 0, medals: 0 };
  const al = await aliases();
  const buys = await purchasesIn(e.startsAt, e.endsAt);
  const rows: { eventId: string; participant: string; name: string; dex: number; source: string; createdAt: Date }[] = [];
  for (const b of buys)
    for (const n of b.names)
      for (const dex of dexFromName(n, al))
        if (dex >= e.dexFrom && dex <= e.dexTo) rows.push({ eventId: e.id, participant: b.participant, name: b.name, dex, source: b.source, createdAt: b.at });
  const added = rows.length ? (await db.dexEntry.createMany({ data: rows, skipDuplicates: true })).count : 0;

  // medalhas
  let medals = 0;
  const counts = await db.dexEntry.groupBy({ by: ["participant"], where: { eventId: e.id }, _count: true });
  // a Pokédex não dá mais MLPB Points (pedido do dono): medalhas ficam só como conquista
  for (const m of medalsOf(e).map((x) => ({ ...x, points: 0 }))) {
    const need = medalTarget(e, m.pct);
    for (const c of counts.filter((x) => x._count >= need)) {
      const exists = await db.dexMedal.findUnique({ where: { eventId_participant_pct: { eventId: e.id, participant: c.participant, pct: m.pct } } });
      if (exists) continue;
      try {
        await db.dexMedal.create({ data: { eventId: e.id, participant: c.participant, pct: m.pct, points: m.points } });
      } catch {
        continue; // outra execução já entregou
      }
      medals++;
      const who = await db.dexEntry.findFirst({ where: { eventId: e.id, participant: c.participant }, select: { name: true } });
      const name = who?.name ?? "";
      if (m.points > 0) {
        const { credit } = await import("../points");
        await credit({ phone: c.participant, name, points: m.points, source: "EVENTO", refId: `DEX-${e.id}-${m.pct}`, note: `Medalha ${m.pct}% — ${e.title}`, skipMemberCheck: true }).catch(() => null);
      }
      await announceMedal(e, c.participant, name, m).catch(() => {});
    }
  }
  return { added, medals };
}

async function announceMedal(e: { title: string; region: string }, participant: string, name: string, m: Medal) {
  const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
  const first = (name || "Alguém").split(" ")[0];
  const { sendText } = await import("../zapi");
  const { siteUrl } = await import("../orders");
  if (group) await sendText(group, `🏅 *${first}* conquistou a medalha de *${m.pct}%* da Pokédex ${e.region}!${m.points ? ` +${m.points} MLPB Points 🪙` : ""}\n\nVeja o ranking 👉 ${siteUrl()}/pokedex`);
  // notificação no celular de quem ganhou (se ativou)
  const user = await db.user.findFirst({ where: { phone: { in: [participant, participant.slice(2), `${participant.slice(0, 4)}9${participant.slice(4)}`, `${participant.slice(2, 4)}9${participant.slice(4)}`] } }, select: { id: true } });
  if (user) await import("../push").then((p) => p.sendPush(user.id, { title: `🏅 Medalha ${m.pct}%!`, body: `Você completou ${m.pct}% da Pokédex ${e.region}${m.points ? ` e ganhou ${m.points} pontos` : ""}.`, url: "/pokedex", tag: "dex-medal" })).catch(() => 0);
}

/** Ranking: mais Pokémon primeiro; empate → quem chegou antes. */
export async function ranking(eventId: string, limit = 50) {
  const rows = await db.dexEntry.groupBy({ by: ["participant"], where: { eventId }, _count: true, _max: { createdAt: true } });
  rows.sort((a, b) => b._count - a._count || (a._max.createdAt?.getTime() ?? 0) - (b._max.createdAt?.getTime() ?? 0));
  const names = new Map((await db.dexEntry.findMany({ where: { eventId, participant: { in: rows.slice(0, limit).map((r) => r.participant) } }, distinct: ["participant"], select: { participant: true, name: true } })).map((r) => [r.participant, r.name]));
  return rows.map((r, i) => ({ pos: i + 1, participant: r.participant, name: names.get(r.participant) ?? "", count: r._count }));
}

/** Itens comprados no período que o site não reconheceu como Pokémon (para o admin corrigir). */
export async function unmatched(eventId: string) {
  const e = await db.dexEvent.findUnique({ where: { id: eventId } });
  if (!e) return [];
  const al = await aliases();
  const seen = new Map<string, number>();
  for (const b of await purchasesIn(e.startsAt, e.endsAt))
    for (const n of b.names) if (!dexFromName(n, al).length) seen.set(normalizeCardName(n), (seen.get(normalizeCardName(n)) ?? 0) + 1);
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([name, times]) => ({ name, times }));
}

/** Roda no agendador: recalcula os eventos ativos a cada ~5 minutos. */
export async function dexTick() {
  const last = await db.setting.findUnique({ where: { key: "dexLastRun" } });
  if (last && Date.now() - Number(last.value) < 5 * 60_000) return;
  await db.setting.upsert({ where: { key: "dexLastRun" }, create: { key: "dexLastRun", value: String(Date.now()) }, update: { value: String(Date.now()) } });
  const now = new Date();
  const active = await db.dexEvent.findMany({ where: { startsAt: { lte: now }, endsAt: { gte: new Date(now.getTime() - 3600_000) } } });
  for (const e of active) await recomputeEvent(e.id);
}

export { pokemonName };

/** Fim do evento: credita os prêmios do ranking na carteira (crédito e fretes grátis). Não entrega duas vezes. */
export async function deliverPrizes(eventId: string) {
  const e = await db.dexEvent.findUnique({ where: { id: eventId } });
  if (!e) return { error: "Evento não encontrado." };
  const prizes = prizesOf(e).filter((p) => (p.creditCents ?? 0) > 0 || (p.frete ?? 0) > 0);
  if (!prizes.length) return { error: "Coloque o valor do crédito e/ou fretes grátis nos prêmios antes de entregar." };
  const rank = await ranking(eventId, 10);
  const { walletAdd } = await import("../wallet");
  const lines: string[] = [];
  for (const p of prizes.sort((a, b) => a.place - b.place)) {
    const w = rank.find((r) => r.pos === p.place);
    if (!w) continue;
    if ((p.creditCents ?? 0) > 0) await walletAdd({ phone: w.participant, name: w.name, kind: "CREDITO", amount: p.creditCents!, reason: `${p.place}º lugar — ${e.title}`, refId: `DEXPRIZE-${e.id}-${p.place}` });
    if ((p.frete ?? 0) > 0) await walletAdd({ phone: w.participant, name: w.name, kind: "FRETE", amount: p.frete!, reason: `${p.place}º lugar — ${e.title}`, refId: `DEXPRIZE-${e.id}-${p.place}` });
    lines.push(`${["🥇", "🥈", "🥉"][p.place - 1] ?? `${p.place}º`} *${(w.name || "Treinador").split(" ")[0]}* — ${w.count} Pokémon · ${p.text}`);
  }
  await db.dexEvent.update({ where: { id: e.id }, data: { finishedAt: new Date() } });
  const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
  if (group && lines.length) {
    const { sendText } = await import("../zapi");
    await sendText(group, `🏁 *Fim da ${e.title}!*\n\n${lines.join("\n")}\n\nOs prêmios já estão na carteira MLPB de cada um. Obrigado a todos os treinadores! 🧡`).catch(() => {});
  }
  return { ok: `✔ Prêmios entregues para ${lines.length} vencedor(es) — já estão na carteira.` };
}
