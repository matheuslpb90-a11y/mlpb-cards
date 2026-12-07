import Link from "next/link";
import { db } from "@/lib/db";
import { formatBRL } from "@/lib/money";
import { phoneKey } from "@/lib/phone";
import { WalletForm } from "./WalletForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Carteira MLPB — Painel" };
const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function WalletAdmin({ searchParams }: { searchParams: Promise<{ tel?: string }> }) {
  const { tel } = await searchParams;
  const key = tel ? phoneKey(tel) : "";
  const sums = await db.walletEntry.groupBy({ by: ["phone", "kind"], _sum: { amount: true } });
  const byPhone = new Map<string, { credit: number; frete: number }>();
  for (const r of sums) {
    const b = byPhone.get(r.phone) ?? { credit: 0, frete: 0 };
    if (r.kind === "CREDITO") b.credit = r._sum.amount ?? 0; else b.frete = r._sum.amount ?? 0;
    byPhone.set(r.phone, b);
  }
  const holders = [...byPhone.entries()].filter(([, b]) => b.credit > 0 || b.frete > 0).sort((a, b) => b[1].credit - a[1].credit);
  const names = new Map((await db.walletEntry.findMany({ where: { phone: { in: holders.map((h) => h[0]) }, name: { not: "" } }, distinct: ["phone"], select: { phone: true, name: true } })).map((x) => [x.phone, x.name]));
  const history = await db.walletEntry.findMany({ where: key ? { phone: key } : {}, orderBy: { createdAt: "desc" }, take: 60 });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">💰 Carteira MLPB (crédito e frete grátis)</h1>
      <p className="text-sm text-slate-500">O cliente usa o crédito ao pagar invoices de leilão e compras no site; o frete grátis, ao pedir o envio da caixa ou numa compra com envio. Tudo fica ligado ao WhatsApp dele.</p>
      <WalletForm phone={tel ?? ""} name={key ? names.get(key) ?? "" : ""} />
      <section className="card space-y-2 p-4 text-sm">
        <p className="font-bold">Quem tem saldo ({holders.length})</p>
        {holders.map(([p, b]) => (
          <Link key={p} href={`/admin/carteira?tel=${p}`} className={`flex items-center gap-3 rounded px-2 py-1 hover:bg-white/5 ${p === key ? "bg-brand/10" : ""}`}>
            <span className="flex-1">{names.get(p) || "—"} <span className="text-slate-500">+{p}</span></span>
            <b className="text-green-300">{formatBRL(b.credit)}</b>
            {b.frete > 0 && <span>🚚 ×{b.frete}</span>}
          </Link>
        ))}
        {!holders.length && <p className="text-slate-500">Ninguém com saldo ainda.</p>}
      </section>
      <section className="card space-y-1 p-4 text-sm">
        <p className="font-bold">Movimentações {key ? `de +${key}` : "recentes"}{key && <Link href="/admin/carteira" className="ml-2 text-xs text-brand underline">ver todas</Link>}</p>
        {history.map((h) => (
          <div key={h.id} className="flex gap-3 border-b border-slate-800 py-1">
            <span className="w-28 text-xs text-slate-500">{fmt(h.createdAt)}</span>
            <span className="flex-1">{h.reason} <span className="text-xs text-slate-500">{h.name || ""} +{h.phone}</span></span>
            <b className={h.amount > 0 ? "text-green-300" : "text-red-300"}>{h.kind === "CREDITO" ? `${h.amount > 0 ? "+" : "−"} ${formatBRL(Math.abs(h.amount))}` : `${h.amount > 0 ? "+" : "−"}${Math.abs(h.amount)} 🚚`}</b>
          </div>
        ))}
        {!history.length && <p className="text-slate-500">Nenhuma movimentação.</p>}
      </section>
    </div>
  );
}
