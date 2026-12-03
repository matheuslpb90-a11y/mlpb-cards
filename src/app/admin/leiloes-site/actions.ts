"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { brt } from "@/lib/auction-draft";
import { priceLadder, validLadder } from "@/lib/web-auction/ladder";
import { enqueue, offerToSecond, voidVote, webAuctionTick } from "@/lib/web-auction/core";
import { processOutbox, saveGroupPrefs, type GroupPrefs } from "@/lib/web-auction/outbox";

const refresh = (id?: string) => {
  revalidatePath("/admin/leiloes-site");
  if (id) revalidatePath(`/admin/leiloes-site/${id}`);
  revalidatePath("/leiloes");
};

export type MetaInput = { title: string; description: string; coverUrl: string; startNow: boolean; startDate: string; startTime: string; durationHours: number | null; endDate: string; endTime: string };

function resolveDates(m: MetaInput) {
  const opensAt = m.startNow ? new Date() : brt(m.startDate, m.startTime);
  const endsAt = m.durationHours ? new Date(opensAt.getTime() + m.durationHours * 3600_000) : brt(m.endDate, m.endTime);
  return { opensAt, endsAt };
}

export async function createWebAuctionAction(m: MetaInput) {
  const admin = await requireAdmin();
  if (!m.title.trim()) return { error: "Informe o título." };
  const { opensAt, endsAt } = resolveDates(m);
  if (!(endsAt > opensAt)) return { error: "O encerramento precisa ser depois da abertura." };
  const last = await db.webAuction.findFirst({ orderBy: { code: "desc" }, select: { code: true } });
  const a = await db.webAuction.create({ data: { code: (last?.code ?? 0) + 1, title: m.title.trim(), description: m.description, coverUrl: m.coverUrl, opensAt, endsAt, createdBy: admin.id } });
  await logActivity("auction_saved", `Leilão do site #${a.code} criado (rascunho)`);
  refresh();
  return { ok: true, id: a.id };
}

export async function updateWebAuctionAction(id: string, m: MetaInput) {
  await requireAdmin();
  const a = await db.webAuction.findUnique({ where: { id } });
  if (!a) return { error: "Leilão não encontrado." };
  if (!["DRAFT", "SCHEDULED"].includes(a.status)) return { error: "Leilão já aberto: não dá para mudar datas e textos." };
  const { opensAt, endsAt } = resolveDates(m);
  if (!(endsAt > opensAt)) return { error: "O encerramento precisa ser depois da abertura." };
  await db.webAuction.update({ where: { id }, data: { title: m.title.trim(), description: m.description, coverUrl: m.coverUrl, opensAt, endsAt } });
  await db.webAuctionItem.updateMany({ where: { auctionId: id }, data: { endsAt } });
  refresh(id);
  return { ok: true };
}

export type ItemInput = {
  id?: string; cardId?: string | null; name: string; setName: string; number: string; condition: string; language: string; finish: string; firstEdition: boolean; note: string;
  images: string[]; marketCents: number; marketSource: string; marketUrl: string; ligaCents: number | null; prices: number[];
};

export async function saveItemAction(auctionId: string, x: ItemInput) {
  await requireAdmin();
  const a = await db.webAuction.findUnique({ where: { id: auctionId } });
  if (!a || !["DRAFT", "SCHEDULED"].includes(a.status)) return { error: "Só dá para editar cartas antes de o leilão abrir." };
  if (!x.name.trim()) return { error: "Informe o nome da carta." };
  const prices = x.prices?.length ? x.prices.map((p) => Math.round(p)) : priceLadder(x.marketCents);
  if (!validLadder(prices)) return { error: "Os 5 valores precisam ser maiores que zero e em ordem crescente." };
  const data = {
    cardId: x.cardId || null, name: x.name.trim(), setName: x.setName.trim(), number: x.number.trim(), condition: x.condition, language: x.language, finish: x.finish,
    firstEdition: x.firstEdition, note: x.note.slice(0, 500), imagesJson: JSON.stringify(x.images.filter(Boolean).slice(0, 8)),
    marketCents: Math.max(0, Math.round(x.marketCents)), marketSource: x.marketSource, marketUrl: x.marketUrl, ligaCents: x.ligaCents, marketFetchedAt: new Date(),
    pricesJson: JSON.stringify(prices), endsAt: a.endsAt,
  };
  if (x.id) await db.webAuctionItem.update({ where: { id: x.id }, data });
  else {
    const pos = await db.webAuctionItem.count({ where: { auctionId } });
    await db.webAuctionItem.create({ data: { ...data, auctionId, position: pos } });
  }
  refresh(auctionId);
  return { ok: true };
}

export async function deleteItemAction(auctionId: string, itemId: string) {
  await requireAdmin();
  const a = await db.webAuction.findUnique({ where: { id: auctionId } });
  if (!a || !["DRAFT", "SCHEDULED"].includes(a.status)) return { error: "Com o leilão aberto, use “Cancelar carta”." };
  await db.webAuctionItem.delete({ where: { id: itemId } });
  refresh(auctionId);
  return { ok: true };
}

/** Busca o valor de mercado na MYP pelo nome + número (com link para conferir a carta). */
export async function mypMarketAction(name: string, number: string, language: string, finish: string) {
  await requireAdmin();
  try {
    const { mypFind, mypPrice } = await import("@/lib/myp");
    const list = await mypFind(name, number);
    const best = list.map((c) => ({ c, p: mypPrice(c, language, finish) })).find((x) => x.p);
    if (!best?.p) return { error: "A MYP não tem preço para essa carta. Digite o valor (ou use o da Liga)." };
    return { ok: true, cents: best.p.cents, url: best.c.link, label: `${best.c.name} · ${best.c.setName} ${best.c.number}`, image: best.c.imageUrl };
  } catch (e) {
    return { error: `Não deu para consultar a MYP agora (${String(e).slice(0, 80)}).` };
  }
}

/** Busca cartas do estoque para adicionar ao leilão. */
export async function searchStockAction(q: string) {
  await requireAdmin();
  if (q.trim().length < 2) return [];
  const rows = await db.card.findMany({
    where: { kind: "CARTA", OR: [{ name: { contains: q, mode: "insensitive" } }, { number: { contains: q } }, { setName: { contains: q, mode: "insensitive" } }] },
    take: 20, orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, setName: true, number: true, condition: true, language: true, finish: true, imageUrl: true, priceCents: true, stock: true },
  });
  return rows;
}

export async function publishWebAuctionAction(id: string) {
  await requireAdmin();
  const a = await db.webAuction.findUnique({ where: { id }, include: { items: true } });
  if (!a || a.status !== "DRAFT") return { error: "Só rascunhos podem ser publicados." };
  if (!a.items.length) return { error: "Adicione pelo menos uma carta." };
  if (a.endsAt <= new Date()) return { error: "O encerramento já passou — ajuste as datas." };
  const bad = a.items.find((i) => !validLadder(JSON.parse(i.pricesJson)));
  if (bad) return { error: `Confira os 5 valores de “${bad.name}”.` };
  const openNow = a.opensAt <= new Date();
  await db.$transaction(async (tx) => {
    await tx.webAuction.update({ where: { id }, data: { status: openNow ? "OPEN" : "SCHEDULED" } });
    await tx.webAuctionItem.updateMany({ where: { auctionId: id }, data: { endsAt: a.endsAt, status: "OPEN", currentIndex: -1, leaderUserId: null } });
    await enqueue(tx, openNow ? "auction.opened" : "auction.scheduled", { auctionId: id });
  });
  await logActivity("auction_command", `Leilão do site #${a.code}: publicado (${openNow ? "aberto" : "agendado"})`);
  await processOutbox().catch(() => {});
  refresh(id);
  return { ok: true };
}

export async function webAuctionCommandAction(id: string, cmd: "encerrar" | "cancelar" | "rascunho") {
  await requireAdmin();
  const a = await db.webAuction.findUnique({ where: { id } });
  if (!a) return { error: "Leilão não encontrado." };
  if (cmd === "encerrar") {
    if (a.status !== "OPEN") return { error: "Só leilões abertos." };
    const now = new Date();
    await db.webAuction.update({ where: { id }, data: { endsAt: now } });
    await db.webAuctionItem.updateMany({ where: { auctionId: id, status: "OPEN" }, data: { endsAt: now } });
    await webAuctionTick(new Date(now.getTime() + 1));
    await processOutbox().catch(() => {});
  }
  if (cmd === "cancelar") {
    await db.webAuction.update({ where: { id }, data: { status: "CANCELLED" } });
    await db.webAuctionItem.updateMany({ where: { auctionId: id, status: "OPEN" }, data: { status: "CANCELLED" } });
  }
  if (cmd === "rascunho") {
    if (a.status !== "SCHEDULED") return { error: "Só leilões agendados voltam para rascunho." };
    await db.webAuction.update({ where: { id }, data: { status: "DRAFT" } });
  }
  await logActivity("auction_command", `Leilão do site #${a.code}: ${cmd}`);
  refresh(id);
  return { ok: true };
}

export async function itemCommandAction(itemId: string, cmd: "cancelar" | "segundo" | "republicar", targetAuctionId?: string) {
  const admin = await requireAdmin();
  const it = await db.webAuctionItem.findUnique({ where: { id: itemId } });
  if (!it) return { error: "Carta não encontrada." };
  if (cmd === "cancelar") {
    const u = await db.webAuctionItem.updateMany({ where: { id: itemId, status: "OPEN" }, data: { status: "CANCELLED" } });
    if (!u.count) return { error: "Só cartas abertas podem ser canceladas." };
  }
  if (cmd === "segundo") {
    const r = await offerToSecond(itemId);
    if ("error" in r) return r;
    await processOutbox().catch(() => {});
  }
  if (cmd === "republicar") {
    if (!["UNSOLD", "PAYMENT_EXPIRED", "CANCELLED"].includes(it.status)) return { error: "Só cartas não vendidas, canceladas ou com pagamento vencido." };
    const target = await db.webAuction.findUnique({ where: { id: targetAuctionId ?? "" } });
    if (!target || target.status !== "DRAFT") return { error: "Escolha um leilão em rascunho para colocar a carta." };
    const pos = await db.webAuctionItem.count({ where: { auctionId: target.id } });
    const { id: _id, auctionId: _a, createdAt: _c, updatedAt: _u, ...rest } = it;
    await db.webAuctionItem.create({
      data: { ...rest, auctionId: target.id, position: pos, endsAt: target.endsAt, status: "OPEN", currentIndex: -1, leaderUserId: null, winnerUserId: null, winningCents: null, wonAt: null, invoiceId: null, endingNotified: false },
    });
  }
  await logActivity("auction_command", `Leilão do site: carta “${it.name}” — ${cmd} (por ${admin.name})`);
  refresh(it.auctionId);
  return { ok: true };
}

export async function voidVoteAction(voteId: string) {
  const admin = await requireAdmin();
  const r = await voidVote(voteId, admin.id);
  if ("error" in r) return r;
  await logActivity("auction_command", `Leilão do site: voto ${voteId.slice(-6)} anulado por ${admin.name}`);
  refresh();
  return r;
}

export async function saveGroupPrefsAction(p: GroupPrefs) {
  await requireAdmin();
  await saveGroupPrefs(p);
  refresh();
  return { ok: true };
}

/** “+ Novo leilão”: cria um rascunho e abre a tela única de edição. */
export async function quickCreateAction() {
  const admin = await requireAdmin();
  const last = await db.webAuction.findFirst({ orderBy: { code: "desc" }, select: { code: true } });
  const code = (last?.code ?? 0) + 1;
  const opensAt = new Date(Date.now() + 24 * 3600_000);
  const a = await db.webAuction.create({ data: { code, title: `${code}º Leilão MLPB Cards`, opensAt, endsAt: new Date(opensAt.getTime() + 72 * 3600_000), createdBy: admin.id } });
  return { id: a.id };
}

async function mypFor(name: string, number: string, language: string, finish: string) {
  try {
    const { mypFind, mypPrice } = await import("@/lib/myp");
    const list = await mypFind(name, number);
    const best = list.map((c) => ({ c, p: mypPrice(c, language, finish) })).find((x) => x.p);
    return best?.p ? { cents: best.p.cents, url: best.c.link, image: best.c.imageUrl } : null;
  } catch {
    return null;
  }
}

/** “📚 Coleção”: adiciona cartas do estoque de uma vez (preço da MYP; se não tiver, o preço da loja). */
export async function addFromStockAction(auctionId: string, cardIds: string[]) {
  await requireAdmin();
  const a = await db.webAuction.findUnique({ where: { id: auctionId } });
  if (!a || !["DRAFT", "SCHEDULED"].includes(a.status)) return { error: "Só antes de o leilão abrir." };
  const cards = await db.card.findMany({ where: { id: { in: cardIds.slice(0, 60) } } });
  let pos = await db.webAuctionItem.count({ where: { auctionId } });
  let noPrice = 0;
  for (let k = 0; k < cards.length; k += 6) {
    const chunk = cards.slice(k, k + 6);
    const prices = await Promise.all(chunk.map((c) => mypFor(c.name, c.number, c.language, c.finish)));
    for (let j = 0; j < chunk.length; j++) {
      const c = chunk[j], m = prices[j];
      const market = m?.cents ?? c.priceCents;
      if (!m) noPrice++;
      await db.webAuctionItem.create({
        data: {
          auctionId, position: pos++, cardId: c.id, name: c.name, setName: c.setName, number: c.number, condition: c.condition, language: c.language, finish: c.finish,
          imagesJson: JSON.stringify([c.imageUrl || m?.image].filter(Boolean)), marketCents: market, marketSource: m ? "myp" : "manual", marketUrl: m?.url ?? "",
          marketFetchedAt: new Date(), pricesJson: JSON.stringify(priceLadder(market)), endsAt: a.endsAt,
        },
      });
    }
  }
  refresh(auctionId);
  return { ok: `✔ ${cards.length} carta(s) adicionada(s)${noPrice ? ` · ${noPrice} sem preço na MYP (usei o preço da loja — confira)` : ""}.` };
}

/**
 * “♻️ Importar”: uma carta por linha → Nome; número; valor de mercado (opcional); condição; idioma; tipo
 * Ex.: Charizard ex; 199/165; 850; NM; Português; Foil
 */
export async function importItemsAction(auctionId: string, text: string) {
  await requireAdmin();
  const a = await db.webAuction.findUnique({ where: { id: auctionId } });
  if (!a || !["DRAFT", "SCHEDULED"].includes(a.status)) return { error: "Só antes de o leilão abrir." };
  const { CONDITIONS, FINISHES, LANGUAGES } = await import("@/lib/catalog");
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 100);
  let pos = await db.webAuctionItem.count({ where: { auctionId } });
  let ok = 0;
  const bad: string[] = [];
  for (const line of lines) {
    const [name = "", number = "", market = "", cond = "", lang = "", fin = ""] = line.split(/[;\t|]/).map((s) => s.trim());
    if (!name) { bad.push(line); continue; }
    const condition = CONDITIONS.find((c) => c.value.toLowerCase() === cond.toLowerCase())?.value ?? "NM";
    const language = LANGUAGES.find((l) => l.value.toLowerCase().startsWith(lang.toLowerCase()) && lang)?.value ?? "Português";
    const finish = (FINISHES as readonly string[]).find((f) => f.toLowerCase() === fin.toLowerCase()) ?? "Normal";
    let cents = Math.round(Number(market.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".")) * 100) || 0;
    let source = cents ? "manual" : "";
    let url = "", image = "";
    if (!cents) {
      const m = await mypFor(name, number, language, finish);
      if (m) { cents = m.cents; source = "myp"; url = m.url; image = m.image; }
    }
    if (!cents) { bad.push(`${line} (sem preço — informe o valor de mercado)`); continue; }
    await db.webAuctionItem.create({
      data: { auctionId, position: pos++, name, number, condition, language, finish, imagesJson: JSON.stringify(image ? [image] : []), marketCents: cents, marketSource: source, marketUrl: url, marketFetchedAt: new Date(), pricesJson: JSON.stringify(priceLadder(cents)), endsAt: a.endsAt },
    });
    ok++;
  }
  refresh(auctionId);
  return { ok: `✔ ${ok} carta(s) importada(s).${bad.length ? ` Não entraram: ${bad.join(" · ")}` : ""}` };
}
