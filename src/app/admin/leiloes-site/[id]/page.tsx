/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatBRL } from "@/lib/money";
import { toBrtParts } from "@/lib/auction-draft";
import { ITEM_STATUS, WA_STATUS } from "@/lib/web-auction/flag";
import { MetaForm } from "../MetaForm";
import { AuctionButtons, ItemActions, ItemsToolbar, VoidVoteButton } from "./Controls";

export const dynamic = "force-dynamic";
const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const LBL = ["Inicial", "−10%", "Mercado", "+15%", "Comprar agora"];

export default async function WebAuctionEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await db.webAuction.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" }, include: { votes: { orderBy: { createdAt: "desc" } } } } } });
  if (!a) notFound();
  const userIds = [...new Set(a.items.flatMap((i) => [...i.votes.map((v) => v.userId), i.winnerUserId ?? ""]).filter(Boolean))];
  const users = new Map((await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, phone: true, unpaidCount: true } })).map((u) => [u.id, u]));
  const invoices = new Map((await db.invoice.findMany({ where: { webAuctionId: id } })).map((i) => [i.id, i]));
  const drafts = (await db.webAuction.findMany({ where: { status: "DRAFT", id: { not: id } }, select: { id: true, code: true, title: true } })).map((d) => ({ id: d.id, label: `#${d.code} ${d.title}` }));
  const editable = ["DRAFT", "SCHEDULED"].includes(a.status);
  const o = toBrtParts(a.opensAt), e = toBrtParts(a.endsAt);
  const prices = (j: string) => { try { return JSON.parse(j) as number[]; } catch { return []; } };

  return (
    <div className="space-y-4">
      <Link href="/admin/leiloes-site" className="text-sm text-slate-400">← Leilões no site</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">#{a.code} {a.title}</h1>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-sm">{WA_STATUS[a.status]}</span>
        {a.status !== "DRAFT" && <Link href={`/leilao/${a.code}`} target="_blank" className="text-sm text-brand underline">ver no site ↗</Link>}
      </div>
      <MetaForm id={a.id} locked={!editable} initial={{ title: a.title, description: a.description, coverUrl: a.coverUrl, startNow: false, startDate: o.date, startTime: o.time, durationHours: null, endDate: e.date, endTime: e.time }} />

      <section className="card space-y-3 p-4">
        <p className="flex items-center gap-2 text-sm font-black tracking-wide"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-red-600 text-white">🃏</span>ITENS DO LEILÃO</p>
        {editable ? <ItemsToolbar auctionId={a.id} count={a.items.length} /> : <p className="text-sm text-slate-400">{a.items.length} itens · com o leilão aberto não dá para adicionar cartas.</p>}
      </section>
      <div className="space-y-3">
        {a.items.map((it) => {
          const p = prices(it.pricesJson);
          const imgs = prices(it.imagesJson) as unknown as string[];
          const inv = it.invoiceId ? invoices.get(it.invoiceId) : null;
          const winner = it.winnerUserId ? users.get(it.winnerUserId) : null;
          return (
            <div key={it.id} className="card flex flex-wrap gap-3 p-3 text-sm">
              {imgs[0] ? <img src={imgs[0]} alt="" className="h-28 w-20 rounded object-cover" /> : <div className="flex h-28 w-20 items-center justify-center rounded bg-black/40">🃏</div>}
              <div className="min-w-[220px] flex-1 space-y-1">
                <p className="font-bold">{it.name} <span className="font-normal text-slate-400">· {it.setName} {it.number} · {it.condition} · {it.language} · {it.finish}{it.firstEdition ? " · 1ª ed." : ""}</span></p>
                <p className="text-xs text-slate-500">Mercado {formatBRL(it.marketCents)} ({it.marketSource || "—"}){it.marketUrl && <> · <a href={it.marketUrl} target="_blank" className="underline">MYP ↗</a></>}{it.ligaCents ? ` · Liga ${formatBRL(it.ligaCents)}` : ""}</p>
                <div className="flex flex-wrap gap-1">
                  {p.map((c, i) => <span key={i} className={`rounded px-2 py-0.5 text-xs ${i === it.currentIndex ? "bg-brand font-bold text-black" : i < it.currentIndex ? "bg-white/5 text-slate-500 line-through" : "bg-white/10"}`}>{LBL[i]}: {formatBRL(c)}</span>)}
                </div>
                <p className="text-xs"><b>{ITEM_STATUS[it.status] ?? it.status}</b>{it.leaderUserId && it.status === "OPEN" ? ` · lidera ${users.get(it.leaderUserId)?.name ?? "?"}` : ""} · encerra {fmt(it.endsAt)}</p>
                {winner && (
                  <p className="text-xs text-green-300">🏆 {winner.name} (+{winner.phone}) · {formatBRL(it.winningCents ?? 0)}{winner.unpaidCount ? <span className="text-red-300"> · ⚠️ {winner.unpaidCount} arremate(s) não pago(s) antes</span> : null}
                    {inv && <> · invoice #{inv.code} <b>{inv.status === "PAGO" ? "✅ pago" : inv.status === "CANCELADO" ? "❌ cancelado" : `⏳ pendente até ${fmt(inv.dueAt)}`}</b></>}</p>
                )}
                {it.votes.length > 0 && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-slate-400">{it.votes.filter((v) => !v.voidedAt).length} voto(s)</summary>
                    <ul className="mt-1 space-y-0.5">
                      {it.votes.map((v) => (
                        <li key={v.id} className={v.voidedAt ? "text-slate-600 line-through" : ""}>
                          {fmt(v.createdAt)} · {users.get(v.userId)?.name ?? "?"} · {formatBRL(v.priceCents)} {v.voidedAt ? "(anulado)" : it.status === "OPEN" && <VoidVoteButton voteId={v.id} />}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
              <ItemActions auctionId={a.id} itemId={it.id} status={it.status} editable={editable} drafts={drafts}
                initial={{ id: it.id, cardId: it.cardId, name: it.name, setName: it.setName, number: it.number, condition: it.condition, language: it.language, finish: it.finish, firstEdition: it.firstEdition, note: it.note, images: imgs, marketCents: it.marketCents, marketSource: it.marketSource, marketUrl: it.marketUrl, ligaCents: it.ligaCents, prices: p }} />
            </div>
          );
        })}
        {!a.items.length && <div className="card p-8 text-center text-slate-500"><p className="text-4xl">🗃️</p><p className="font-semibold">Nenhum item adicionado ainda</p><p className="text-xs">Adicione pelo menos uma carta para publicar o leilão.</p></div>}
      </div>
      <div className="sticky bottom-0 z-30 -mx-4 border-t border-slate-700 bg-black/90 px-4 py-3 backdrop-blur">
        <AuctionButtons id={a.id} status={a.status} />
      </div>
    </div>
  );
}
