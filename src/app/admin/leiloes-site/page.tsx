import Link from "next/link";
import { db } from "@/lib/db";
import { formatBRL } from "@/lib/money";
import { MetaForm } from "./MetaForm";
import { GroupPrefsBox } from "./GroupPrefsBox";
import { GROUP_PREF_LABELS, getGroupPrefs } from "@/lib/web-auction/outbox";
import { WA_STATUS, auctionsEnabled } from "@/lib/web-auction/flag";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leilões no site — Painel" };

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function WebAuctionsAdmin() {
  const [list, prefs, pendingInv] = await Promise.all([
    db.webAuction.findMany({ orderBy: { code: "desc" }, take: 60, include: { items: { select: { status: true, currentIndex: true, winningCents: true } } } }),
    getGroupPrefs(),
    db.invoice.findMany({ where: { webAuctionId: { not: null }, status: "PENDENTE" }, select: { totalCents: true, dueAt: true } }),
  ]);
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86400_000);
  const d = (x: Date) => new Date(x.getTime() - 3 * 3600_000).toISOString();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">🗳️ Leilões no site (votação por valores fixos)</h1>
        <Link href="/admin/leiloes" className="btn-outline ml-auto text-sm">← Leilões por enquete no WhatsApp</Link>
      </div>
      {!auctionsEnabled() && (
        <p className="rounded bg-amber-950/50 p-3 text-sm text-amber-200">🔒 <b>Modo teste:</b> só admins veem os leilões do site. Para abrir ao público, coloque <code>AUCTIONS_ENABLED=1</code> nas variáveis da Vercel e faça o Redeploy.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-3 text-sm"><p className="text-slate-500">Pagamentos pendentes</p><p className="text-xl font-bold">{pendingInv.length} · {formatBRL(pendingInv.reduce((s, i) => s + i.totalCents, 0))}</p></div>
        <div className="card p-3 text-sm"><p className="text-slate-500">Ao vivo agora</p><p className="text-xl font-bold">{list.filter((a) => a.status === "OPEN").length}</p></div>
        <div className="card p-3 text-sm"><p className="text-slate-500">Agendados</p><p className="text-xl font-bold">{list.filter((a) => a.status === "SCHEDULED").length}</p></div>
      </div>

      <div className="space-y-2">
        {list.map((a) => {
          const sold = a.items.filter((i) => i.winningCents);
          return (
            <Link key={a.id} href={`/admin/leiloes-site/${a.id}`} className="card flex flex-wrap items-center gap-3 p-3 text-sm hover:border-brand">
              <span className="font-bold">#{a.code} {a.title}</span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{WA_STATUS[a.status] ?? a.status}</span>
              <span className="text-slate-500">{a.items.length} carta(s) · {fmt(a.opensAt)} → {fmt(a.endsAt)}</span>
              {sold.length > 0 && <span className="ml-auto text-green-300">{sold.length} vendida(s) · {formatBRL(sold.reduce((s, i) => s + (i.winningCents ?? 0), 0))}</span>}
            </Link>
          );
        })}
        {!list.length && <p className="card p-6 text-center text-sm text-slate-500">Nenhum leilão no site ainda.</p>}
      </div>

      <h2 className="text-lg font-bold">➕ Novo leilão</h2>
      <MetaForm initial={{ title: "", description: "", coverUrl: "", startNow: false, startDate: d(tomorrow).slice(0, 10), startTime: "20:00", durationHours: 72, endDate: d(tomorrow).slice(0, 10), endTime: "22:00" }} />
      <GroupPrefsBox initial={prefs} labels={GROUP_PREF_LABELS} />
    </div>
  );
}
