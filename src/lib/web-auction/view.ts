import "server-only";
import { db } from "../db";
import { getCurrentUser, profileComplete } from "../auth";
import { auctionsEnabled } from "./flag";
import { closeDueItems, invoiceSoldItems, prices } from "./core";
import { maskName } from "./ladder";

/** Quem pode ver o leilão do site: todos com AUCTIONS_ENABLED=1; senão só admins (modo teste). */
export async function canSeeAuctions() {
  if (auctionsEnabled()) return true;
  const u = await getCurrentUser();
  return u?.role === "ADMIN";
}

const json = <T,>(s: string, fb: T): T => {
  try { return JSON.parse(s) as T; } catch { return fb; }
};

/** Dados ao vivo de um leilão para a tela do cliente (sem dados pessoais: só apelidos mascarados). */
export async function liveAuction(code: number) {
  const a0 = await db.webAuction.findUnique({ where: { code } });
  if (!a0 || a0.status === "DRAFT") return null;
  // encerramento "preguiçoso": carta vencida é encerrada na hora em que alguém abre a página
  if (a0.status === "OPEN") {
    const closed = await closeDueItems(new Date(), a0.id).catch(() => 0);
    if (closed) await invoiceSoldItems(new Date()).catch(() => 0);
  }
  const a = await db.webAuction.findUnique({
    where: { code },
    include: { items: { orderBy: { position: "asc" }, include: { votes: { where: { voidedAt: null }, orderBy: { createdAt: "desc" }, take: 12 } } } },
  });
  if (!a) return null;
  const user = await getCurrentUser();
  const ids = [...new Set(a.items.flatMap((i) => i.votes.map((v) => v.userId)))];
  const names = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const watched = user ? new Set((await db.webAuctionWatch.findMany({ where: { userId: user.id, itemId: { in: a.items.map((i) => i.id) } } })).map((w) => w.itemId)) : new Set<string>();
  return {
    serverNow: Date.now(),
    me: user ? { loggedIn: true, canVote: profileComplete(user) } : { loggedIn: false, canVote: false },
    auction: { code: a.code, title: a.title, description: a.description, coverUrl: a.coverUrl, status: a.status, opensAt: a.opensAt.getTime(), endsAt: a.endsAt.getTime() },
    items: a.items.map((i) => ({
      id: i.id, name: i.name, setName: i.setName, number: i.number, condition: i.condition, language: i.language, finish: i.finish, firstEdition: i.firstEdition, note: i.note,
      images: json<string[]>(i.imagesJson, []), marketCents: i.marketCents, marketSource: i.marketSource, marketUrl: i.marketUrl,
      prices: prices(i), currentIndex: i.currentIndex, status: i.status, endsAt: i.endsAt.getTime(),
      leader: i.leaderUserId ? maskName(names.get(i.leaderUserId) ?? "") : null,
      youLead: !!user && i.leaderUserId === user.id,
      youWon: !!user && i.winnerUserId === user.id,
      watched: watched.has(i.id),
      history: i.votes.map((v) => ({ who: maskName(names.get(v.userId) ?? ""), cents: v.priceCents, at: v.createdAt.getTime(), you: !!user && v.userId === user.id })),
    })),
  };
}
export type LiveAuction = NonNullable<Awaited<ReturnType<typeof liveAuction>>>;
