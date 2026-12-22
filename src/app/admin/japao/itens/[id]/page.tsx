import Link from "next/link";
import { notFound } from "next/navigation";
import { asAdmin } from "@/lib/jp/db";
import { usersById } from "@/lib/jp/admin-data";
import { formatPct, formatRate, formatReais, formatYen, JP_ITEM_LABEL } from "@/lib/jp/format";
import { jpRealCost, jpSaving } from "@/lib/jp/pricing";
import { ItemEditForm } from "../../forms";

export const dynamic = "force-dynamic";

export default async function JpItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const it = await asAdmin((tx) => tx.jpItem.findUnique({ where: { id } }));
  if (!it) notFound();
  const u = (await usersById([it.userId])).get(it.userId);
  const c = jpRealCost(it);
  const profit = it.priceCents - c.costCents;
  const sav = jpSaving(it.priceCents, it.mypCents, it.ligaCents);
  const row = (k: string, v: string, cls = "") => <div className={`flex justify-between gap-3 ${cls}`}><span>{k}</span><span className="tabular-nums">{v}</span></div>;
  return (
    <div className="space-y-4">
      <Link href="/admin/japao/itens" className="text-sm text-brand hover:underline">← Itens</Link>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-1 p-4 text-sm text-slate-600">
          <h2 className="mb-2 font-semibold text-slate-900">{it.name} <span className="text-xs font-normal text-slate-500">· {u?.name} · {JP_ITEM_LABEL[it.status]} · {it.paidAt ? "pago" : "pagamento pendente"}</span></h2>
          {row("Ienes", formatYen(it.yen))}
          {row("Câmbio (na cotação)", formatRate(it.rate))}
          {row("Valor no Japão", formatReais(c.yenCents))}
          {row(`Taxa da compradora (${formatPct(it.buyerPct)})`, formatReais(c.buyerFeeCents))}
          {row("Custo do item", formatReais(c.costCents), "font-semibold text-slate-900")}
          {row("Peso (para o frete)", `${it.weightG} g`)}
          {row(`Preço pelo mercado (${formatPct(it.marketPct)} da menor referência)`, formatReais(it.marketCents))}
          {row(`Preço mínimo (margem ${formatPct(it.minMarginPct)})`, formatReais(it.minCents))}
          {row("Preço final", formatReais(it.priceCents), "font-semibold text-slate-900")}
          {row("Lucro", `${formatReais(profit)} (${formatPct(it.priceCents ? (profit / it.priceCents) * 100 : 0)})`, profit < 0 ? "text-red-300" : "text-green-300")}
          {row("MYP / Liga", `${it.mypCents ? formatReais(it.mypCents) : "—"} / ${it.ligaCents ? formatReais(it.ligaCents) : "—"}`)}
          {row("Economia mostrada ao cliente", sav.cents ? `${formatReais(sav.cents)} (${sav.pct}%)` : "—")}
          {it.floorUsed && <p className="mt-2 rounded border border-amber-700 bg-amber-950/60 p-2 text-amber-200">⚠️ A trava de preço mínimo foi usada nesta cotação.</p>}
          {it.priceOverride && <p className="mt-2 text-xs">✍️ Preço final definido manualmente.</p>}
          <div className="flex flex-wrap gap-3 pt-2 text-xs">
            {it.jpLink && <a href={it.jpLink} target="_blank" rel="noreferrer" className="text-brand underline">Anúncio no Japão</a>}
            {it.mypLink && <a href={it.mypLink} target="_blank" rel="noreferrer" className="text-brand underline">MYP</a>}
            {it.ligaLink && <a href={it.ligaLink} target="_blank" rel="noreferrer" className="text-brand underline">Liga</a>}
          </div>
        </section>
        <section className="card p-4"><ItemEditForm it={it} /></section>
      </div>
    </div>
  );
}
