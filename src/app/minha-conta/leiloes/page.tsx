/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { formatBRL } from "@/lib/money";
import { PushToggle } from "@/components/PushToggle";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meus leilões — MLPB Cards" };

export default async function MyAuctions() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/minha-conta/leiloes");
  const votes = await db.webAuctionVote.findMany({ where: { userId: user.id, voidedAt: null }, orderBy: { createdAt: "desc" }, include: { item: { include: { auction: true } } }, take: 300 });
  // uma linha por carta (o voto mais alto da pessoa)
  const byItem = new Map<string, (typeof votes)[number]>();
  for (const v of votes) if (!byItem.has(v.itemId) || byItem.get(v.itemId)!.priceIndex < v.priceIndex) byItem.set(v.itemId, v);
  const invIds = [...new Set([...byItem.values()].map((v) => v.item.invoiceId).filter(Boolean) as string[])];
  const invoices = new Map((await db.invoice.findMany({ where: { id: { in: invIds } } })).map((i) => [i.id, i]));

  const rows = [...byItem.values()].map((v) => {
    const it = v.item;
    const inv = it.invoiceId ? invoices.get(it.invoiceId) : null;
    const won = it.winnerUserId === user.id;
    const status =
      it.status === "OPEN" ? (it.leaderUserId === user.id ? ["Liderando", "text-green-300"] : ["Coberto", "text-amber-300"])
      : won && inv?.status === "PAGO" ? ["Pago ✅", "text-green-300"]
      : won && inv?.status === "PENDENTE" ? ["Arrematado – pagar", "text-brand"]
      : won && it.status === "PAYMENT_EXPIRED" ? ["Prazo vencido", "text-red-300"]
      : ["Perdido", "text-slate-500"];
    let img = "";
    try { img = (JSON.parse(it.imagesJson) as string[])[0] ?? ""; } catch {}
    return { v, it, inv, won, status, img };
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/minha-conta" className="text-sm text-slate-400">← Minha conta</Link>
      <h1 className="text-2xl font-bold">🗳️ Meus leilões</h1>
      <PushToggle loggedIn />
      <Link href="/minha-conta/notificacoes" className="card block p-3 text-sm hover:border-brand">🔔 Escolher o que quero receber (celular e WhatsApp) →</Link>
      {user.unpaidCount > 0 && <p className="rounded bg-red-950/50 p-3 text-sm text-red-300">⚠️ Você tem {user.unpaidCount} arremate(s) não pago(s) no prazo. Novas faltas podem bloquear sua participação.</p>}
      <div className="space-y-2">
        {rows.map(({ v, it, inv, won, status, img }) => (
          <div key={it.id} className="card flex items-center gap-3 p-3 text-sm">
            {img ? <img src={img} alt="" className="h-16 w-12 rounded object-cover" /> : <div className="flex h-16 w-12 items-center justify-center rounded bg-black/40">🃏</div>}
            <div className="min-w-0 flex-1">
              <Link href={`/leilao/${it.auction.code}?carta=${it.id}`} className="font-semibold hover:underline">{it.name} <span className="font-normal text-slate-500">{it.number}</span></Link>
              <p className="text-xs text-slate-500">{it.auction.title} · seu voto {formatBRL(v.priceCents)}{won && it.winningCents ? ` · arremate ${formatBRL(it.winningCents)}` : ""}</p>
              <p className={`text-xs font-bold ${status[1]}`}>{status[0]}</p>
            </div>
            {won && inv?.status === "PENDENTE" && <a href={`/fatura/${inv.code}?t=${inv.token}`} className="btn-primary text-sm">Pagar</a>}
          </div>
        ))}
        {!rows.length && <p className="card p-6 text-center text-slate-500">Você ainda não votou em nenhum leilão do site. <Link href="/leiloes" className="text-brand underline">Ver leilões</Link></p>}
      </div>
    </div>
  );
}
