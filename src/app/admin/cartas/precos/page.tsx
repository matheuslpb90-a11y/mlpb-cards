import Link from "next/link";
import { db } from "@/lib/db";
import { CONDITION_FACTOR, getMarketConfig, marketPending, suggest } from "@/lib/market-prices";
import { MYP_ATTRIBUTION } from "@/lib/myp";
import { PriceTable, type PriceRow } from "./PriceTable";
import { MarketSettings } from "./MarketSettings";

export const dynamic = "force-dynamic";

export default async function MarketPricesPage() {
  const [cfg, status, cards] = await Promise.all([
    getMarketConfig(),
    marketPending(),
    db.card.findMany({
      where: { kind: "CARTA", active: true, stock: { gt: 0 } },
      select: { id: true, name: true, setName: true, number: true, language: true, finish: true, condition: true, priceCents: true, imageUrl: true, stock: true },
    }),
  ]);
  const market = new Map((await db.cardMarket.findMany({ where: { cardId: { in: cards.map((c) => c.id) } } })).map((m) => [m.cardId, m]));
  const perMin = process.env.MYP_API_KEY ? 30 : 6;

  const rows: PriceRow[] = [];
  const noPrice: { name: string; number: string; error: string }[] = [];
  for (const c of cards) {
    const m = market.get(c.id);
    if (!m) continue;
    if (!m.cents) {
      noPrice.push({ name: c.name, number: c.number, error: m.error });
      continue;
    }
    const sug = suggest(m.cents, c.condition, cfg);
    const diff = c.priceCents ? Math.round(((sug - c.priceCents) / c.priceCents) * 100) : 100;
    if (Math.abs(diff) < cfg.minDiff) continue;
    rows.push({ ...c, marketCents: m.cents, basis: m.basis, link: m.link, suggested: sug, diff, checkedAt: m.checkedAt.toISOString() });
  }
  rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  return (
    <div className="space-y-4">
      <Link href="/admin/cartas" className="text-sm text-slate-500 hover:underline">← Cartas</Link>
      <h1 className="text-2xl font-bold">💹 Atualizar preços pelo mercado</h1>
      <p className="text-sm text-slate-600">
        O site consulta sozinho o preço de cada carta do estoque na MYP Cards (o menor preço à venda no mesmo idioma e tipo) e sugere um preço novo.
        Você confere e aplica só o que quiser. Nada muda sem você clicar em aplicar.
      </p>

      <div className="card space-y-1 p-3 text-sm">
        <p>
          📊 <strong>{status.total - status.pending}</strong> de <strong>{status.total}</strong> cartas em estoque já consultadas.
          {status.pending > 0 && (
            <> Faltam {status.pending} — o site consulta cerca de {perMin} nomes por minuto (limite da MYP), então leva uns <strong>{Math.ceil(status.pending / perMin)} min</strong>. Pode fechar a página e voltar depois.</>
          )}
        </p>
        <p className="text-xs text-slate-500">Cada carta é conferida de novo a cada 7 dias. {MYP_ATTRIBUTION} — <a href="https://mypcards.com" target="_blank" rel="noreferrer" className="underline">mypcards.com</a></p>
      </div>

      <MarketSettings cfg={cfg} />
      <p className="text-xs text-slate-500">
        O preço da MYP é de carta NM. Para outros estados o sugerido é reduzido: {Object.entries(CONDITION_FACTOR).filter(([, f]) => f < 1).map(([k, f]) => `${k} ${Math.round(f * 100)}%`).join(", ")}.
      </p>

      <PriceTable rows={rows} minDiff={cfg.minDiff} />

      {noPrice.length > 0 && (
        <details className="card p-3 text-sm">
          <summary className="cursor-pointer font-semibold">🔎 {noPrice.length} carta(s) sem preço de mercado</summary>
          <ul className="mt-2 space-y-0.5 text-slate-600">
            {noPrice.slice(0, 200).map((n, i) => (
              <li key={i}>{n.name} {n.number && <span className="text-slate-400">({n.number})</span>} — {n.error || "sem preço"}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
