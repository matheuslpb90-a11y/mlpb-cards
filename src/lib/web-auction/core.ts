import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { normalizePhone } from "../phone";
import { AUCTION_PAYMENT_DEADLINE_HOURS, BUY_NOW_INDEX, extendedEnd, voteBlockReason } from "./ladder";

type Tx = Prisma.TransactionClient;
export class VoteConflict extends Error {}

/** Grava um aviso na fila (na mesma transação da mudança). */
export function enqueue(tx: Tx, type: string, payload: Record<string, unknown>) {
  return tx.notificationOutbox.create({ data: { type, payloadJson: JSON.stringify(payload) } });
}

export const prices = (item: { pricesJson: string }) => {
  try {
    return JSON.parse(item.pricesJson) as number[];
  } catch {
    return [];
  }
};

/**
 * Registra um voto. Atômico: o UPDATE só acontece se a carta continua aberta, o valor ainda é maior que o atual
 * e o usuário não é o líder — dois cliques no mesmo valor ao mesmo tempo: só um passa.
 */
export async function placeVote(userId: string, itemId: string, priceIndex: number, now = new Date()) {
  const item = await db.webAuctionItem.findUnique({ where: { id: itemId }, include: { auction: true } });
  if (!item) return { error: "Carta não encontrada." };
  const reason = voteBlockReason({ now, auction: item.auction, item, userId, priceIndex });
  if (reason) return { error: reason };
  const ladder = prices(item);
  const cents = ladder[priceIndex];
  if (!cents) return { error: "Valor inválido." };
  const buyNow = priceIndex === BUY_NOW_INDEX;
  const ext = buyNow ? null : extendedEnd(now, item.endsAt);
  const prevLeader = item.leaderUserId;
  try {
    await db.$transaction(async (tx) => {
      const upd = await tx.webAuctionItem.updateMany({
        where: {
          id: itemId,
          status: "OPEN",
          currentIndex: { lt: priceIndex },
          endsAt: { gt: now },
          OR: [{ leaderUserId: null }, { leaderUserId: { not: userId } }],
        },
        data: {
          currentIndex: priceIndex,
          leaderUserId: userId,
          ...(ext ? { endsAt: ext } : {}),
          ...(buyNow ? { status: "SOLD", winnerUserId: userId, winningCents: cents, wonAt: now, endsAt: now } : {}),
        },
      });
      if (upd.count !== 1) throw new VoteConflict();
      await tx.webAuctionVote.create({ data: { itemId, userId, priceIndex, priceCents: cents } });
      await enqueue(tx, "item.bid", { itemId, priceCents: cents, buyNow });
      if (prevLeader && prevLeader !== userId) await enqueue(tx, "item.outbid", { itemId, userId: prevLeader, priceCents: cents });
      if (buyNow) await enqueue(tx, "item.bought_now", { itemId, priceCents: cents });
    });
  } catch (e) {
    if (e instanceof VoteConflict) return { error: "Alguém votou nesse valor primeiro. A tela foi atualizada — confira o valor atual." };
    throw e;
  }
  if (buyNow) await invoiceSoldItems(now, { itemIds: [itemId] });
  return { ok: true, buyNow, priceCents: cents };
}

/** Encerra as cartas vencidas (idempotente: rodar duas vezes não muda nada na segunda). */
export async function closeDueItems(now = new Date(), auctionId?: string) {
  const due = await db.webAuctionItem.findMany({
    where: { status: "OPEN", endsAt: { lte: now }, auction: { status: "OPEN" }, ...(auctionId ? { auctionId } : {}) },
  });
  let closed = 0;
  for (const it of due) {
    const sold = it.currentIndex >= 0 && !!it.leaderUserId;
    const upd = await db.webAuctionItem.updateMany({
      where: { id: it.id, status: "OPEN", endsAt: { lte: now }, currentIndex: it.currentIndex, leaderUserId: it.leaderUserId },
      data: sold ? { status: "SOLD", winnerUserId: it.leaderUserId, winningCents: prices(it)[it.currentIndex], wonAt: now } : { status: "UNSOLD" },
    });
    closed += upd.count;
  }
  return closed;
}

let invoiceLock: Promise<unknown> = Promise.resolve();
/**
 * Cria o invoice das cartas vendidas que ainda não têm (um por vencedor por leilão). Idempotente:
 * as cartas só ganham o invoice se ainda estiverem sem — se outra execução já fez, desfaz a criação.
 */
export async function invoiceSoldItems(now = new Date(), opts: { itemIds?: string[] } = {}) {
  const run = async () => {
    const sold = await db.webAuctionItem.findMany({
      where: { status: "SOLD", invoiceId: null, winnerUserId: { not: null }, ...(opts.itemIds ? { id: { in: opts.itemIds } } : {}) },
      include: { auction: true },
    });
    const groups = new Map<string, typeof sold>();
    for (const it of sold) {
      const k = `${it.auctionId}|${it.winnerUserId}`;
      groups.set(k, [...(groups.get(k) ?? []), it]);
    }
    let created = 0;
    for (const items of groups.values()) {
      const user = await db.user.findUnique({ where: { id: items[0].winnerUserId! } });
      if (!user) continue;
      const ids = items.map((i) => i.id);
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await db.$transaction(async (tx) => {
            const last = await tx.invoice.findFirst({ orderBy: { code: "desc" }, select: { code: true } });
            const { randomBytes } = await import("crypto");
            const inv = await tx.invoice.create({
              data: {
                code: (last?.code ?? 5000) + 1,
                token: randomBytes(12).toString("hex"),
                webAuctionId: items[0].auctionId,
                phone: normalizePhone(user.phone),
                name: user.name,
                itemsJson: JSON.stringify(items.map((i) => ({ title: `${i.name}${i.number ? ` (${i.number})` : ""} · ${i.condition} · ${i.language}`, cents: i.winningCents ?? 0 }))),
                totalCents: items.reduce((s, i) => s + (i.winningCents ?? 0), 0),
                dueAt: new Date(now.getTime() + AUCTION_PAYMENT_DEADLINE_HOURS * 3600_000),
              },
            });
            const upd = await tx.webAuctionItem.updateMany({ where: { id: { in: ids }, invoiceId: null, status: "SOLD" }, data: { invoiceId: inv.id } });
            if (upd.count !== ids.length) throw new Error("já faturado");
            await enqueue(tx, "item.won", { invoiceId: inv.id, userId: user.id, itemIds: ids });
          });
          created++;
          break;
        } catch (e) {
          if (String(e).includes("já faturado")) break;
          if (!/Unique constraint/i.test(String(e)) || attempt === 2) throw e; // código repetido: tenta de novo
        }
      }
    }
    return created;
  };
  // evita duas criações em paralelo no mesmo servidor
  const p = invoiceLock.then(run, run);
  invoiceLock = p.catch(() => {});
  return p;
}

/** Abre/fecha leilões, avisos de "acabando", encerra cartas, gera invoices, lembretes e vencimentos. Idempotente. */
export async function webAuctionTick(now = new Date()) {
  // abre os agendados
  const toOpen = await db.webAuction.findMany({ where: { status: "SCHEDULED", opensAt: { lte: now } } });
  for (const a of toOpen) {
    await db.$transaction(async (tx) => {
      const u = await tx.webAuction.updateMany({ where: { id: a.id, status: "SCHEDULED" }, data: { status: "OPEN" } });
      if (u.count) await enqueue(tx, "auction.opened", { auctionId: a.id });
    });
  }
  // falta 1 h / 10 min
  const open = await db.webAuction.findMany({ where: { status: "OPEN" } });
  for (const a of open) {
    const left = a.endsAt.getTime() - now.getTime();
    for (const [flag, ms, label] of [["notified1h", 3600_000, "1h"], ["notified10m", 600_000, "10m"]] as const) {
      if (left > 0 && left <= ms && !a[flag]) {
        await db.$transaction(async (tx) => {
          const u = await tx.webAuction.updateMany({ where: { id: a.id, [flag]: false }, data: { [flag]: true, ...(flag === "notified10m" ? { notified1h: true } : {}) } });
          if (u.count) await enqueue(tx, "auction.ending_soon", { auctionId: a.id, left: label });
        });
        break;
      }
    }
  }
  // lista de desejos: carta acabando (10 min)
  const ending = await db.webAuctionItem.findMany({ where: { status: "OPEN", endingNotified: false, endsAt: { gt: now, lte: new Date(now.getTime() + 600_000) }, auction: { status: "OPEN" } } });
  for (const it of ending) {
    await db.$transaction(async (tx) => {
      const u = await tx.webAuctionItem.updateMany({ where: { id: it.id, endingNotified: false }, data: { endingNotified: true } });
      if (u.count) await enqueue(tx, "item.watchlist_ending", { itemId: it.id });
    });
  }
  await closeDueItems(now);
  await invoiceSoldItems(now);
  // leilão termina quando não sobra carta aberta
  for (const a of open) {
    const left = await db.webAuctionItem.count({ where: { auctionId: a.id, status: "OPEN" } });
    if (left === 0 && (a.endsAt <= now || (await db.webAuctionItem.count({ where: { auctionId: a.id } })) > 0)) {
      await db.$transaction(async (tx) => {
        const u = await tx.webAuction.updateMany({ where: { id: a.id, status: "OPEN" }, data: { status: "ENDED" } });
        if (u.count) await enqueue(tx, "auction.ended", { auctionId: a.id });
      });
    }
  }
  await paymentTick(now);
}

/** Lembretes de pagamento (24 h e 2 h antes) e vencimento do prazo. */
export async function paymentTick(now = new Date()) {
  const pending = await db.invoice.findMany({ where: { webAuctionId: { not: null }, status: "PENDENTE" } });
  for (const inv of pending) {
    const left = inv.dueAt.getTime() - now.getTime();
    if (left <= 0) {
      await db.$transaction(async (tx) => {
        const u = await tx.invoice.updateMany({ where: { id: inv.id, status: "PENDENTE" }, data: { status: "CANCELADO" } });
        if (!u.count) return;
        const items = await tx.webAuctionItem.findMany({ where: { invoiceId: inv.id } });
        await tx.webAuctionItem.updateMany({ where: { invoiceId: inv.id, status: "SOLD" }, data: { status: "PAYMENT_EXPIRED" } });
        const winner = items[0]?.winnerUserId;
        if (winner) await tx.user.update({ where: { id: winner }, data: { unpaidCount: { increment: 1 } } });
        await enqueue(tx, "payment.expired", { invoiceId: inv.id, userId: winner ?? null, itemIds: items.map((i) => i.id) });
      });
      if (inv.creditCents > 0) await import("../auctions").then((m) => m.refundInvoiceCredit(inv)).catch(() => {});
      continue;
    }
    // lembretes: guardados no próprio invoice (remindedAt = 24h; sentAt não é usado aqui)
    const stage = left <= 2 * 3600_000 ? "2h" : left <= 24 * 3600_000 ? "24h" : null;
    if (!stage) continue;
    const marker = `web-reminder-${stage}-${inv.id}`;
    const already = await db.notificationOutbox.findFirst({ where: { type: "payment.reminder", payloadJson: { contains: marker } }, select: { id: true } });
    if (already) continue;
    await db.$transaction(async (tx) => enqueue(tx, "payment.reminder", { invoiceId: inv.id, stage, marker }));
  }
}

/** Admin: anula um voto (carta aberta). A carta volta para o voto válido anterior. */
export async function voidVote(voteId: string, adminId: string) {
  return db.$transaction(async (tx) => {
    const v = await tx.webAuctionVote.findUnique({ where: { id: voteId }, include: { item: true } });
    if (!v || v.voidedAt) return { error: "Voto não encontrado ou já anulado." };
    if (v.item.status !== "OPEN") return { error: "Só dá para anular voto de carta ainda aberta." };
    await tx.webAuctionVote.update({ where: { id: voteId }, data: { voidedAt: new Date(), voidedBy: adminId } });
    const best = await tx.webAuctionVote.findFirst({ where: { itemId: v.itemId, voidedAt: null }, orderBy: [{ priceIndex: "desc" }, { createdAt: "asc" }] });
    await tx.webAuctionItem.update({ where: { id: v.itemId }, data: { currentIndex: best?.priceIndex ?? -1, leaderUserId: best?.userId ?? null } });
    return { ok: true };
  });
}

/** Admin: oferece a carta ao 2º colocado (maior voto de outra pessoa abaixo do vencedor). */
export async function offerToSecond(itemId: string) {
  const it = await db.webAuctionItem.findUnique({ where: { id: itemId } });
  if (!it || it.status !== "PAYMENT_EXPIRED") return { error: "Só para cartas com pagamento vencido." };
  const second = await db.webAuctionVote.findFirst({
    where: { itemId, voidedAt: null, userId: { not: it.winnerUserId ?? "" } },
    orderBy: [{ priceIndex: "desc" }, { createdAt: "asc" }],
  });
  if (!second) return { error: "Não há 2º colocado nesta carta." };
  await db.webAuctionItem.update({
    where: { id: itemId },
    data: { status: "SOLD", winnerUserId: second.userId, winningCents: second.priceCents, wonAt: new Date(), invoiceId: null, currentIndex: second.priceIndex, leaderUserId: second.userId },
  });
  await invoiceSoldItems(new Date(), { itemIds: [itemId] });
  return { ok: true };
}
