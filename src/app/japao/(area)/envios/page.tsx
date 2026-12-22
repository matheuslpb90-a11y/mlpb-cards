import { requireUser } from "@/lib/auth";
import { getJpPublicConfig } from "@/lib/jp/db";
import { clientItems, clientShipping } from "@/lib/jp/client-data";
import { correiosLink, formatReais, JP_CONDITION_LABEL, JP_DELIVERY_LABEL, JP_DELIVERY_STATUS_LABEL, JP_PACKAGE_LABEL, jpDeliverySentLabel } from "@/lib/jp/format";
import { CopyText } from "@/components/admin/CopyText";
import { Badge, DELIVERY_TONE, JpPhoto, PKG_TONE, Timeline } from "@/components/jp/JpBits";
import { JpShipForm } from "@/components/jp/JpShipForm";
import { JpCardPay } from "@/components/jp/JpCardPay";
import { jpCardTotal } from "@/lib/jp/pricing";

export const metadata = { title: "Envios — MLPB Japão" };

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function JpEnvios() {
  const user = await requireUser("/japao/envios");
  const [items, ship, cfg] = await Promise.all([clientItems(user.id), clientShipping(user.id), getJpPublicConfig()]);
  const card = cfg.cardOn;
  const cardQuotes: Record<string, { baseCents: number; feeCents: number; totalCents: number; feePct: number } | undefined> = {};
  for (const c of ship.charges) if (!c.paidAt && c.amountCents > 0) cardQuotes[c.id] = { ...jpCardTotal(c.amountCents, cfg.cardFeePct), feePct: cfg.cardFeePct };
  const list = ship.lists[0];
  const frozen = list ? ship.listItems.filter((l) => l.listId === list.id) : [];
  const eligible = frozen.map((l) => ({ ...items.find((i) => i.id === l.itemId)!, selected: l.selected })).filter((i) => i.id && !i.packageId);
  const notYet = items.filter((i) => ["COMPRADO", "A_CAMINHO"].includes(i.status) || (list && i.status === "ARMAZEM" && !frozen.some((f) => f.itemId === i.id)));
  const stored = items.filter((i) => i.status === "ARMAZEM" && !i.packageId);

  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Lista de envio da semana</h2>
        <p className="text-xs text-slate-500">
          Os itens vêm do Japão para a MLPB e a gente entrega pra você. O preço do item cobre só o item. Quando a caixa chega, você recebe uma cobrança única com a sua
          parte do frete internacional, a sua parte do imposto de importação (a MLPB paga aos Correios por você) e o frete nacional ou a entrega.
        </p>
        {!list ? (
          <p className="text-sm text-slate-600">Nenhuma lista aberta agora. {stored.length > 0 ? `Você tem ${stored.length} item(ns) guardado(s) no fornecedor para a próxima lista.` : ""}</p>
        ) : (
          <>
            <p className="rounded-lg bg-brand/10 p-2 text-sm font-semibold text-brand">Lista de envio aberta até {fmt(list.closesAt)}</p>
            {list.joined && (
              <p className="text-sm">
                ✅ Você está inscrito: {list.shared ? "caixa compartilhada" : "caixa só sua"} · {JP_DELIVERY_LABEL[list.delivery] ?? list.delivery}.
              </p>
            )}
            {eligible.length === 0 ? (
              <p className="text-sm text-slate-500">Você não tem itens no fornecedor nesta lista.</p>
            ) : (
              <JpShipForm listId={list.id} items={eligible} joined={list.joined} shared={list.joined ? list.shared : true} delivery={list.delivery} motoArea={cfg.motoArea} />
            )}
          </>
        )}
        {notYet.length > 0 && (
          <div className="space-y-1 text-sm">
            {notYet.map((i) => (
              <p key={i.id} className="flex items-center gap-2 text-slate-500">
                <JpPhoto src={i.photo} className="h-8 w-8" /> <span className="min-w-0 flex-1 truncate">{i.name}</span> <Badge tone="gray">Aguardando chegada: vai para a próxima lista</Badge>
              </p>
            ))}
          </div>
        )}
      </section>

      {ship.packages.map((p) => {
        const mine = items.filter((i) => i.packageId === p.id);
        const c = ship.charges.find((x) => x.packageId === p.id);
        const step = c && c.deliveryStatus === "ENTREGUE" ? "ENTREGUE" : c && c.deliveryStatus === "ENVIADO" ? "SAIU" : p.status;
        return (
          <article key={p.id} className="card space-y-4 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500">{p.shared ? "Caixa compartilhada" : "Caixa só sua"}</p>
                <p className="text-lg font-bold">#{p.code}</p>
                {p.sentAt && <p className="text-xs text-slate-500">Saiu do Japão em {fmt(p.sentAt)}{p.arrivedAt ? ` · chegou na MLPB em ${fmt(p.arrivedAt)}` : ""}</p>}
              </div>
              <Badge tone={c ? DELIVERY_TONE[c.deliveryStatus] ?? "gray" : PKG_TONE[p.status] ?? "gray"}>
                {c ? (c.deliveryStatus === "ENVIADO" ? jpDeliverySentLabel(c.delivery) : c.deliveryStatus === "ENTREGUE" ? "Entregue" : c.paidAt ? "Pago · preparando envio" : "Aguardando pagamento") : JP_PACKAGE_LABEL[p.status] ?? p.status}
              </Badge>
            </div>
            <Timeline status={step} />
            {c && (
              <div className={`space-y-1 rounded-lg border p-3 text-sm ${c.paidAt ? "border-green-800" : "border-amber-700"}`}>
                <p className="font-semibold">Cobrança do envio</p>
                <p className="flex justify-between"><span>Frete internacional (sua parte, pelo peso)</span><span className="shrink-0 whitespace-nowrap pl-2 tabular-nums">{formatReais(c.freightCents)}</span></p>
                <p className="flex justify-between"><span>Imposto de importação (sua parte, pelo valor)</span><span className="shrink-0 whitespace-nowrap pl-2 tabular-nums">{formatReais(c.taxCents)}</span></p>
                <p className="flex justify-between"><span>{c.delivery === "RETIRADA" ? "Retirada em mãos" : c.delivery === "MOTO" ? "Entrega por moto" : "Frete nacional (Correios)"}</span><span className="shrink-0 whitespace-nowrap pl-2 tabular-nums">{formatReais(c.nationalCents)}</span></p>
                <p className="flex justify-between border-t border-slate-200 pt-1 font-bold"><span>Total</span><span className="shrink-0 whitespace-nowrap pl-2 tabular-nums">{formatReais(c.amountCents)}</span></p>
                {c.paidAt ? (
                  <p className="font-semibold text-green-400">Pago ✓</p>
                ) : (
                  <div className="mt-1 space-y-1">
                    <p>Pague por Pix e mande o comprovante no WhatsApp da loja. Seus itens são enviados depois do pagamento.</p>
                    {cfg.pixKey && (
                      <p className="flex flex-wrap items-center gap-2">
                        <code className="break-all rounded bg-black/40 px-2 py-1 text-brand-amber">{cfg.pixKey}</code> <CopyText text={cfg.pixKey} label="📋 Copiar chave Pix" />
                      </p>
                    )}
                    {card && cardQuotes[c.id] && <JpCardPay kind="ENVIO" chargeId={c.id} {...cardQuotes[c.id]!} />}
                  </div>
                )}
                <p className="pt-1 text-xs text-slate-500">
                  Entrega: {JP_DELIVERY_LABEL[c.delivery] ?? c.delivery} · {c.deliveryStatus === "ENVIADO" ? jpDeliverySentLabel(c.delivery) : JP_DELIVERY_STATUS_LABEL[c.deliveryStatus] ?? c.deliveryStatus}
                </p>
                {c.tracking && (
                  <a href={correiosLink(c.tracking)} target="_blank" rel="noreferrer" className="text-sm text-brand underline">📮 Rastreio: {c.tracking}</a>
                )}
              </div>
            )}
            <div className="divide-y divide-slate-200">
              {mine.map((i) => (
                <div key={i.id} className="flex items-center gap-3 py-2 text-sm">
                  <JpPhoto src={i.photo} className="h-10 w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{i.name}</span>
                    <span className="text-xs text-slate-500">{JP_CONDITION_LABEL[i.condition]} · {i.quantity} carta(s)</span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatReais(i.priceCents)}</span>
                </div>
              ))}
            </div>
          </article>
        );
      })}
    </div>
  );
}
