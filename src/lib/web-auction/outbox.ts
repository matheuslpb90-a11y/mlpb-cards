import "server-only";
import { db } from "../db";
import { formatBRL } from "../money";
import { siteUrl } from "../orders";
import { log, sendText } from "../zapi";
import { maskName } from "./ladder";
import { readPrefs, type NotifyEvent } from "../notify-prefs";

// Envia os avisos da fila (NotificationOutbox) pelo bot do WhatsApp, com nova tentativa e espera crescente.
// Cada aviso tem um id único (event_id), então um aviso nunca é mandado duas vezes.

export type GroupPrefs = { scheduled: boolean; opened: boolean; ending: boolean; bid: boolean; boughtNow: boolean; ended: boolean; tagAll: boolean };
export const GROUP_PREF_LABELS: Record<keyof Omit<GroupPrefs, "tagAll">, string> = {
  scheduled: "📅 Leilão agendado",
  opened: "🔥 Leilão abriu",
  ending: "⏳ Acabando (falta 1 h e 10 min)",
  bid: "💰 Novo lance numa carta",
  boughtNow: "⚡ Carta arrematada no Comprar agora",
  ended: "🏁 Leilão encerrado",
};
const DEFAULT_PREFS: GroupPrefs = { scheduled: true, opened: true, ending: true, bid: true, boughtNow: true, ended: true, tagAll: true };

export async function getGroupPrefs(): Promise<GroupPrefs> {
  const s = await db.setting.findUnique({ where: { key: "webAuctionNotify" } });
  let c: Partial<GroupPrefs> = {};
  try { c = JSON.parse(s?.value || "{}"); } catch {}
  return { ...DEFAULT_PREFS, ...c };
}
export async function saveGroupPrefs(p: GroupPrefs) {
  const value = JSON.stringify(p);
  await db.setting.upsert({ where: { key: "webAuctionNotify" }, create: { key: "webAuctionNotify", value }, update: { value } });
}

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const auctionUrl = (code: number, itemId?: string) => `${siteUrl()}/leilao/${code}${itemId ? `?carta=${itemId}` : ""}`;

async function groupId() {
  return (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value ?? "";
}

async function toGroup(text: string, tagAll = false) {
  const g = await groupId();
  if (!g) return;
  const { whapiEnabled, whapiTextEx } = await import("../whapi");
  if (tagAll && whapiEnabled()) {
    const { groupInfo } = await import("../moderation");
    const { WHATSAPP_NUMBER } = await import("../whatsapp");
    const { phoneKey } = await import("../phone");
    const info = await groupInfo(g).catch(() => null);
    const people = info ? info.participants.map((p) => p.phone).filter((p) => phoneKey(p) !== phoneKey(WHATSAPP_NUMBER)) : [];
    await whapiTextEx(g, text, { mentions: people });
  } else await sendText(g, text);
}

/** Aviso no privado: notificação no celular (push, se a pessoa ativou) + WhatsApp (se aceita avisos lá). */
async function toUser(userId: string | null | undefined, kind: NotifyEvent, text: string, push?: { title: string; body: string; url?: string; tag?: string }) {
  if (!userId) return;
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u) return;
  const pref = readPrefs(u.notifyJson)[kind];
  if (push && pref.push) await import("../push").then((m) => m.sendPush(userId, push)).catch(() => 0);
  if (!pref.whats || !u.waOptIn || !u.phone) return;
  const { privateChat } = await import("../auctions");
  const { normalizePhone } = await import("../phone");
  await sendText(await privateChat(normalizePhone(u.phone)), text);
}

async function item(id: string) {
  return db.webAuctionItem.findUnique({ where: { id }, include: { auction: true } });
}
const title = (i: { name: string; number: string }) => `${i.name}${i.number ? ` (${i.number})` : ""}`;


/** Notificação no celular para todos que marcaram esse tipo de aviso (leilão novo / acabando). */
async function pushToFans(kind: NotifyEvent, msg: { title: string; body: string; url: string; tag: string }) {
  const subs = await db.pushSubscription.findMany({ select: { userId: true }, distinct: ["userId"] });
  if (!subs.length) return;
  const users = await db.user.findMany({ where: { id: { in: subs.map((x) => x.userId) } }, select: { id: true, notifyJson: true } });
  const { sendPush } = await import("../push");
  for (const u of users) if (readPrefs(u.notifyJson)[kind].push) await sendPush(u.id, msg).catch(() => 0);
}

/** Monta e envia um aviso. Lança erro se o envio falhar (aí tenta de novo depois). */
async function deliver(type: string, p: Record<string, unknown>, prefs: GroupPrefs) {
  switch (type) {
    case "auction.scheduled": {
      const a = await db.webAuction.findUnique({ where: { id: String(p.auctionId) }, include: { _count: { select: { items: true } } } });
      if (a && prefs.scheduled) await toGroup(`📅 *Leilão agendado no site!*\n\n*${a.title}*\n🃏 ${a._count.items} cartas\n🕒 Abre ${fmt(a.opensAt)} · encerra ${fmt(a.endsAt)}\n\n👉 ${auctionUrl(a.code)}`);
      return;
    }
    case "auction.opened": {
      const a = await db.webAuction.findUnique({ where: { id: String(p.auctionId) }, include: { _count: { select: { items: true } } } });
      if (a) await pushToFans("auctionOpened", { title: "🔥 Leilão aberto!", body: `${a.title} — ${a._count.items} cartas. Toque para ver.`, url: `/leilao/${a.code}`, tag: `auction-${a.id}` });
      if (a && prefs.opened) await toGroup(`🔥 *Começou o leilão no site!*\n\n*${a.title}*\n🃏 ${a._count.items} cartas\n🏁 Encerra ${fmt(a.endsAt)}\n\nVote no valor que quer pagar — quem der o maior leva. 👉 ${auctionUrl(a.code)}`, prefs.tagAll);
      return;
    }
    case "auction.ending_soon": {
      const a = await db.webAuction.findUnique({ where: { id: String(p.auctionId) } });
      if (a) await pushToFans("auctionEnding", { title: `⏳ Falta ${p.left === "1h" ? "1 hora" : "10 minutos"}!`, body: `${a.title} está acabando. Toque para dar seus lances.`, url: `/leilao/${a.code}`, tag: `auction-${a.id}` });
      if (a && prefs.ending) await toGroup(`⏳ *Falta ${p.left === "1h" ? "1 hora" : "10 minutos"}* para acabar o leilão *${a.title}*! Corre pra dar seu lance 👉 ${auctionUrl(a.code)}`);
      return;
    }
    case "auction.ended": {
      const a = await db.webAuction.findUnique({ where: { id: String(p.auctionId) }, include: { items: true } });
      if (!a || !prefs.ended) return;
      const sold = a.items.filter((i) => i.status === "SOLD" || i.invoiceId);
      await toGroup(`🏁 *Terminou o leilão ${a.title}!*\n\n${sold.length} de ${a.items.length} cartas arrematadas. Os vencedores recebem o invoice no privado. Obrigado a todos! 🧡`, prefs.tagAll);
      return;
    }
    case "item.bid": {
      const i = await item(String(p.itemId));
      if (!i || !prefs.bid || p.buyNow) return;
      const leader = i.leaderUserId ? await db.user.findUnique({ where: { id: i.leaderUserId }, select: { name: true } }) : null;
      await toGroup(`💰 *${maskName(leader?.name ?? "")}* votou *${formatBRL(Number(p.priceCents))}* em *${title(i)}*! 👉 ${auctionUrl(i.auction.code, i.id)}`);
      return;
    }
    case "item.outbid": {
      const i = await item(String(p.itemId));
      if (i) await toUser(String(p.userId), "outbid", `⚠️ Votaram *${formatBRL(Number(p.priceCents))}* na carta *${title(i)}*, acima do seu voto. Quer cobrir? 👉 ${auctionUrl(i.auction.code, i.id)}`,
        { title: "⚠️ Cobriram seu lance!", body: `${title(i)} agora está em ${formatBRL(Number(p.priceCents))}. Toque para dar outro lance.`, url: `/leilao/${i.auction.code}?carta=${i.id}`, tag: `item-${i.id}` });
      return;
    }
    case "item.bought_now": {
      const i = await item(String(p.itemId));
      if (i && prefs.boughtNow) await toGroup(`⚡ *${title(i)}* foi arrematada no *Comprar agora* por ${formatBRL(Number(p.priceCents))}!`);
      return;
    }
    case "item.won": {
      const inv = await db.invoice.findUnique({ where: { id: String(p.invoiceId) } });
      if (!inv) return;
      const list = JSON.parse(inv.itemsJson) as { title: string; cents: number }[];
      await toUser(String(p.userId), "won", [
        `🏆 Parabéns! Você arrematou no leilão do site:`,
        ...list.map((l) => `• ${l.title} — ${formatBRL(l.cents)}`),
        "",
        `*Total: ${formatBRL(inv.totalCents)}*`,
        `Pague até *${fmt(inv.dueAt)}*: ${siteUrl()}/fatura/${inv.code}?t=${inv.token}`,
      ].join("\n"), { title: "🏆 Você arrematou!", body: `${list.length === 1 ? list[0].title : `${list.length} cartas`} — total ${formatBRL(inv.totalCents)}. Toque para pagar.`, url: `/fatura/${inv.code}?t=${inv.token}`, tag: `inv-${inv.id}` });
      return;
    }
    case "item.watchlist_ending": {
      const i = await item(String(p.itemId));
      if (!i) return;
      const watchers = await db.webAuctionWatch.findMany({ where: { itemId: i.id } });
      for (const w of watchers)
        if (w.userId !== i.leaderUserId) await toUser(w.userId, "watch", `👀 A carta *${title(i)}* da sua lista de desejos acaba em 10 minutos! 👉 ${auctionUrl(i.auction.code, i.id)}`,
          { title: "👀 Acabando em 10 minutos", body: `${title(i)} — da sua lista de desejos.`, url: `/leilao/${i.auction.code}?carta=${i.id}`, tag: `item-${i.id}` });
      return;
    }
    case "payment.reminder": {
      const inv = await db.invoice.findUnique({ where: { id: String(p.invoiceId) } });
      if (!inv || inv.status !== "PENDENTE") return;
      const it = await db.webAuctionItem.findFirst({ where: { invoiceId: inv.id } });
      await toUser(it?.winnerUserId, "payReminder", `⏰ Lembrete: o pagamento do seu arremate (*${formatBRL(inv.totalCents)}*) vence em *${p.stage === "2h" ? "2 horas" : "24 horas"}* (${fmt(inv.dueAt)}). Pague aqui: ${siteUrl()}/fatura/${inv.code}?t=${inv.token}`,
        { title: "⏰ Pagamento do arremate", body: `${formatBRL(inv.totalCents)} — vence em ${p.stage === "2h" ? "2 horas" : "24 horas"}. Toque para pagar.`, url: `/fatura/${inv.code}?t=${inv.token}`, tag: `inv-${inv.id}` });
      return;
    }
    case "payment.expired": {
      const inv = await db.invoice.findUnique({ where: { id: String(p.invoiceId) } });
      if (!inv) return;
      await toUser(p.userId as string | null, "payExpired", `❌ O prazo para pagar o seu arremate (invoice #${inv.code}, ${formatBRL(inv.totalCents)}) venceu e a compra foi cancelada. Arremates não pagos podem bloquear sua participação nos próximos leilões.`,
        { title: "❌ Prazo de pagamento vencido", body: `Invoice #${inv.code} (${formatBRL(inv.totalCents)}) foi cancelado.`, url: "/minha-conta/leiloes", tag: `inv-${inv.id}` });
      const { getOwnerNotify } = await import("../owner-notify");
      const c = await getOwnerNotify();
      if (c.whats) {
        const { privateChat } = await import("../auctions");
        const { WHATSAPP_NUMBER } = await import("../whatsapp");
        await sendText(await privateChat((c.phone || WHATSAPP_NUMBER).replace(/\D/g, "")), `❌ Pagamento vencido: invoice #${inv.code} de ${inv.name} (${formatBRL(inv.totalCents)}). Você pode oferecer ao 2º colocado no painel: ${siteUrl()}/admin/leiloes-site`);
      }
      return;
    }
  }
}

/** Processa a fila: até 30 avisos por vez. Erro → tenta de novo em 1, 2, 4, 8, 16 min; depois de 6 tentativas desiste. */
export async function processOutbox(limit = 30) {
  const prefs = await getGroupPrefs();
  const due = await db.notificationOutbox.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: new Date() } }, orderBy: { createdAt: "asc" }, take: limit });
  let sent = 0;
  for (const ev of due) {
    // "pega" o aviso (se outra execução já pegou, pula)
    const claim = await db.notificationOutbox.updateMany({ where: { id: ev.id, status: "PENDING", attempts: ev.attempts }, data: { attempts: ev.attempts + 1, nextAttemptAt: new Date(Date.now() + 60_000 * 2 ** ev.attempts) } });
    if (!claim.count) continue;
    try {
      await deliver(ev.type, JSON.parse(ev.payloadJson), prefs);
      await db.notificationOutbox.update({ where: { id: ev.id }, data: { status: "SENT", sentAt: new Date(), lastError: "" } });
      sent++;
    } catch (e) {
      await db.notificationOutbox.update({ where: { id: ev.id }, data: { status: ev.attempts + 1 >= 6 ? "FAILED" : "PENDING", lastError: String(e).slice(0, 300) } });
      await log("erro-aviso-leilao-site", { evento: ev.type, id: ev.id, error: String(e).slice(0, 200) });
    }
  }
  return sent;
}
