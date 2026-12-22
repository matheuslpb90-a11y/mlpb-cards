import Link from "next/link";
import { jpAdminReport } from "@/lib/jp/admin-report";
import { formatReais } from "@/lib/jp/format";
import { periodFromParams } from "@/lib/jp/report";

export const dynamic = "force-dynamic";

export default async function JpRelatorios({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const sp = await searchParams;
  const { from, to } = periodFromParams(sp.de, sp.ate);
  const r = await jpAdminReport(from, to);
  const qs = new URLSearchParams({ ...(sp.de ? { de: sp.de } : {}), ...(sp.ate ? { ate: sp.ate } : {}) }).toString();
  const pct = (p: number, rev: number) => (rev ? `${((p / rev) * 100).toFixed(1).replace(".", ",")}%` : "—");
  const Stat = ({ k, v, cls = "" }: { k: string; v: string; cls?: string }) => <div className="card p-3"><p className="text-xs text-slate-500">{k}</p><p className={`text-lg font-bold ${cls}`}>{v}</p></div>;
  const Table = ({ title, list, first }: { title: string; list: typeof r.months; first: string }) => (
    <section className="card overflow-x-auto">
      <h3 className="p-3 font-semibold">{title}</h3>
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs text-slate-500"><tr className="border-y border-slate-200"><th className="p-2">{first}</th><th className="p-2">Itens</th><th className="p-2">Faturamento</th><th className="p-2">Custo</th><th className="p-2">Lucro</th><th className="p-2">%</th><th className="p-2">Economia entregue</th></tr></thead>
        <tbody>
          {list.map((a, n) => (
            <tr key={a.key} className="border-b border-slate-200 last:border-0">
              <td className="p-2">{first === "Cliente" ? `${n + 1}º ` : ""}{a.label}{a.floor > 0 && <span title="Trava de preço mínimo" className="text-amber-300"> ⚠️{a.floor}</span>}</td>
              <td className="p-2">{a.items}</td><td className="p-2 tabular-nums">{formatReais(a.revenue)}</td><td className="p-2 tabular-nums">{formatReais(a.cost)}</td>
              <td className={`p-2 tabular-nums ${a.profit < 0 ? "text-red-300" : "text-green-300"}`}>{formatReais(a.profit)}</td><td className="p-2">{pct(a.profit, a.revenue)}</td><td className="p-2 tabular-nums">{formatReais(a.saving)}</td>
            </tr>
          ))}
          {list.length === 0 && <tr><td colSpan={7} className="p-3 text-center text-slate-500">Sem dados no período.</td></tr>}
        </tbody>
      </table>
    </section>
  );
  return (
    <div className="space-y-4">
      <form className="card flex flex-wrap items-end gap-2 p-3 text-sm">
        <div><label className="label">De</label><input type="date" name="de" defaultValue={sp.de} className="input py-1" /></div>
        <div><label className="label">Até</label><input type="date" name="ate" defaultValue={sp.ate} className="input py-1" /></div>
        <button className="btn-outline py-1.5">Filtrar</button>
        <a href={`/api/admin/japao/relatorio?formato=xlsx&${qs}`} className="btn-primary py-1.5">⬇️ .xlsx (tudo)</a>
        {(["itens", "clientes", "meses", "fretes"] as const).map((t) => <a key={t} href={`/api/admin/japao/relatorio?formato=csv&tabela=${t}&${qs}`} className="btn-outline py-1.5">⬇️ .csv {t}</a>)}
      </form>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat k="Faturamento" v={formatReais(r.total.revenue)} />
        <Stat k="Recebido" v={formatReais(r.total.received)} />
        <Stat k="Custo" v={formatReais(r.total.cost)} />
        <Stat k="Lucro" v={formatReais(r.total.profit)} cls={r.total.profit < 0 ? "text-red-300" : "text-green-300"} />
        <Stat k="Lucro (%)" v={pct(r.total.profit, r.total.revenue)} />
        <Stat k="Economia entregue aos clientes" v={formatReais(r.total.saving)} cls="text-green-400" />
      </div>
      {r.floorItems.length > 0 && (
        <section className="card space-y-1 border-amber-700 bg-amber-950/30 p-3 text-sm">
          <p className="font-semibold text-amber-200">⚠️ Trava de preço mínimo usada em {r.floorItems.length} item(ns)</p>
          {r.floorItems.slice(0, 20).map(({ i, customer }) => (
            <Link key={i.id} href={`/admin/japao/itens/${i.id}`} className="block text-amber-100/90 hover:underline">{i.name} · {customer} · {formatReais(i.priceCents)} (mercado {formatReais(i.marketCents)} &lt; mínimo {formatReais(i.minCents)})</Link>
          ))}
        </section>
      )}
      <Table title="Por mês" list={r.months} first="Mês" />
      <Table title="Ranking de clientes" list={r.ranking} first="Cliente" />
      <p className="text-xs text-slate-500">O detalhamento por item (custo, lucro e %) está no .xlsx e no .csv “itens”, e em cada item na aba Itens.</p>
    </div>
  );
}
