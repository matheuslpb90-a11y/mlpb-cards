import { requireUser } from "@/lib/auth";
import { getJpPublicConfig } from "@/lib/jp/db";
import { clientItems } from "@/lib/jp/client-data";
import { formatReais, jpBalance } from "@/lib/jp/format";
import { CopyText } from "@/components/admin/CopyText";
import { JpItemsList } from "@/components/jp/JpItemsList";
import { JpCardPay } from "@/components/jp/JpCardPay";
import { jpCardQuote } from "@/lib/jp/card";

export const metadata = { title: "Pedidos — MLPB Japão" };

export default async function JpPedidos() {
  const user = await requireUser("/japao/pedidos");
  const [items, cfg] = await Promise.all([clientItems(user.id), getJpPublicConfig()]);
  const { paid, pending } = jpBalance(items);
  const saved = items.reduce((s, i) => s + i.savingsCents, 0);
  const card = pending > 0 ? await jpCardQuote(user.id, "ITENS") : null;
  const inSupplier = items.filter((i) => i.status === "ARMAZEM" || i.status === "NA_LISTA").length;

  return (
    <div className="space-y-4">
      <div className="card border-green-800 bg-gradient-to-br from-green-950/70 to-panel p-4">
        <p className="text-sm text-green-200/80">Economia total acumulada</p>
        <p className="text-3xl font-extrabold text-green-400">{formatReais(saved)}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Investimento total acumulado" value={formatReais(paid)} />
        <Stat label="Itens guardados no armazém" value={String(inSupplier)} />
        <Stat label="Total de itens comprados" value={String(items.length)} />
        <div className={`card p-3 ${pending > 0 ? "border-amber-700" : "border-green-800"}`}>
          <p className="text-xs text-slate-500">Pagamento pendente</p>
          {pending > 0 ? <p className="text-lg font-bold text-amber-300">{formatReais(pending)}</p> : <p className="text-lg font-bold text-green-400">Tudo pago ✓</p>}
        </div>
      </div>
      {pending > 0 && (
        <div className="card space-y-2 border-amber-700 bg-amber-950/40 p-4 text-sm">
          <p>Pague <strong>{formatReais(pending)}</strong> por Pix e mande o comprovante no WhatsApp da loja. A confirmação é feita manualmente.</p>
          {cfg.pixKey && (
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-black/40 px-2 py-1 text-brand-amber">{cfg.pixKey}</code>
              <CopyText text={cfg.pixKey} label="📋 Copiar chave Pix" />
            </div>
          )}
          {card && <JpCardPay kind="ITENS" baseCents={card.baseCents} feeCents={card.feeCents} totalCents={card.totalCents} feePct={card.feePct} />}
        </div>
      )}
      <JpItemsList
        items={items.map((i) => ({
          id: i.id,
          name: i.name,
          photo: i.photo,
          condition: i.condition,
          quantity: i.quantity,
          priceCents: i.priceCents,
          savingsCents: i.savingsCents,
          savingsPct: i.savingsPct,
          paid: !!i.paidAt,
          status: i.status,
        }))}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-bold">{value}</p>
    </div>
  );
}
