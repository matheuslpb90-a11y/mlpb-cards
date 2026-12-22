import Link from "next/link";
import { asAdmin, getJpConfig, jpDbGuard } from "@/lib/jp/db";
import { ConfigForm } from "./forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "MLPB Japão — Painel" };

export default async function JpAdminHome() {
  const [cfg, guard, counts] = await Promise.all([
    getJpConfig(),
    jpDbGuard(),
    asAdmin(async (tx) => ({
      waiting: await tx.jpRequest.count({ where: { status: "AGUARDANDO" } }),
      unpaid: await tx.jpItem.count({ where: { paidAt: null } }),
      inSupplier: await tx.jpItem.count({ where: { status: "ARMAZEM", packageId: null } }),
      floor: await tx.jpItem.count({ where: { floorUsed: true } }),
    })),
  ]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link href="/admin/japao/cotacoes" className="card p-3 hover:border-brand"><p className="text-xs text-slate-500">Aguardando cotação</p><p className="text-2xl font-bold">{counts.waiting}</p></Link>
        <Link href="/admin/japao/itens?pago=nao" className="card p-3 hover:border-brand"><p className="text-xs text-slate-500">Itens sem pagamento</p><p className="text-2xl font-bold">{counts.unpaid}</p></Link>
        <Link href="/admin/japao/pacotes" className="card p-3 hover:border-brand"><p className="text-xs text-slate-500">No fornecedor sem pacote</p><p className="text-2xl font-bold">{counts.inSupplier}</p></Link>
        <Link href="/admin/japao/relatorios" className="card p-3 hover:border-brand"><p className="text-xs text-slate-500">Itens com trava de preço mínimo</p><p className="text-2xl font-bold text-amber-300">{counts.floor}</p></Link>
      </div>
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Configurações de preço (só admin)</h2>
        <p className="text-sm text-slate-500">
          custo = ienes × câmbio × (1 + taxa da compradora) · preço pelo mercado = menor referência × percentual MLPB · preço mínimo = custo × (1 + margem mínima) ·
          preço final = o maior dos dois, arredondado para cima até o próximo valor terminado em 0 ou 5. O frete é cobrado à parte na lista de envio (frete por grama serve só para estimar o pacote); o imposto o cliente paga aos Correios.
        </p>
        <ConfigForm cfg={cfg} />
      </section>
      <p className={`text-xs ${guard.views && guard.role ? "text-green-300" : "text-amber-300"}`}>
        🔒 Proteção no banco: {guard.views ? "views do cliente ativas" : "views do cliente AUSENTES (área do cliente em manutenção)"} · {guard.role ? "papel restrito do cliente ativo" : "papel restrito indisponível (o cliente usa só as views)"}.
      </p>
    </div>
  );
}
