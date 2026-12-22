import { jpCardPaidRefs } from "@/lib/jp/card";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asAdmin, getJpConfig } from "@/lib/jp/db";
import { usersById } from "@/lib/jp/admin-data";
import { correiosLink, formatReais, JP_CONDITION_LABEL, JP_DELIVERY_LABEL, JP_DELIVERY_STATUS_LABEL, JP_PACKAGE_LABEL, jpDeliverySentLabel } from "@/lib/jp/format";
import { jpShipEstimate } from "@/lib/jp/pricing";
import { whatsappLinkTo } from "@/lib/whatsapp";
import { Badge, DELIVERY_TONE, JpPhoto, PKG_TONE, Timeline } from "@/components/jp/JpBits";
import { CostsForm, DeliverForm, ShipJapanForm } from "../../forms";
import { arrivedAction, chargePaidAction, deletePackageAction, packageBackAction, removeFromPackageAction } from "../../actions";

export const dynamic = "force-dynamic";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.mlpbcards.com.br";
const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function JpPacote({ params }: { params: Promise<{ id: string }> }) {
  const cardRefs = await jpCardPaidRefs();
  const { id } = await params;
  const cfg = await getJpConfig();
  const data = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p) return null;
    return {
      p,
      items: await tx.jpItem.findMany({ where: { packageId: id }, orderBy: [{ userId: "asc" }, { createdAt: "asc" }] }),
      charges: await tx.jpShipCharge.findMany({ where: { packageId: id } }),
      entries: p.listId ? await tx.jpShipEntry.findMany({ where: { listId: p.listId } }) : [],
    };
  });
  if (!data) notFound();
  const { p, items, charges, entries } = data;
  const users = await usersById(items.map((i) => i.userId));
  const byUser = [...new Set(items.map((i) => i.userId))];
  const totalW = items.reduce((s, i) => s + i.weightG, 0);
  const estimate = jpShipEstimate(totalW, cfg.costPerGram);
  const canCost = (p.status === "NO_BRASIL" || p.status === "COBRANDO") && !charges.some((c) => c.paidAt || c.deliveryStatus !== "PENDENTE");
  const customers = byUser.map((uid) => {
    const mine = items.filter((i) => i.userId === uid);
    const c = charges.find((x) => x.userId === uid);
    return {
      userId: uid,
      name: users.get(uid)?.name ?? uid,
      weightG: mine.reduce((s, i) => s + i.weightG, 0),
      valueYen: mine.reduce((s, i) => s + i.yen, 0) || mine.reduce((s, i) => s + i.priceCents, 0),
      delivery: c?.delivery ?? entries.find((e) => e.userId === uid)?.delivery ?? "CORREIOS",
      national: c?.nationalCents ?? 0,
    };
  });

  return (
    <div className="space-y-4">
      <Link href="/admin/japao/pacotes" className="text-sm text-brand hover:underline">← Envios</Link>
      <section className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Caixa #{p.code} · {p.shared ? "👥 compartilhada" : "👤 exclusiva"}</h2>
          <Badge tone={PKG_TONE[p.status]}>{JP_PACKAGE_LABEL[p.status]}</Badge>
        </div>
        <Timeline status={p.status} />
        <p className="text-sm text-slate-500">
          {items.length} item(ns) · {byUser.length} cliente(s) · peso {totalW.toLocaleString("pt-BR")} g · frete internacional estimado {formatReais(estimate)}
          {p.tracking && <> · rastreio internacional <a href={correiosLink(p.tracking)} target="_blank" rel="noreferrer" className="font-mono text-brand underline">{p.tracking}</a></>}
          {p.sentAt && ` · saiu ${fmt(p.sentAt)}`}
          {p.arrivedAt && ` · chegou ${fmt(p.arrivedAt)}`}
        </p>

        {p.status === "ABERTO" && <ShipJapanForm id={p.id} />}
        {p.status === "ENVIADO" && (
          <form action={arrivedAction}>
            <input type="hidden" name="id" value={p.id} />
            <button className="btn-primary">📦 A caixa chegou na MLPB</button>
          </form>
        )}
        {(p.status === "ENVIADO" || (p.status === "NO_BRASIL" && !charges.length)) && (
          <form action={packageBackAction}>
            <input type="hidden" name="id" value={p.id} />
            <button className="text-xs text-slate-500 underline">voltar um passo (engano)</button>
          </form>
        )}

        {canCost && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <p className="font-semibold">Custos reais e cobrança de cada cliente</p>
            <CostsForm id={p.id} freight={p.shipTotalCents} tax={p.taxTotalCents} estimate={estimate} customers={customers} />
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold">Clientes desta caixa</h3>
        {byUser.map((uid) => {
          const u = users.get(uid);
          const mine = items.filter((i) => i.userId === uid);
          const c = charges.find((x) => x.userId === uid);
          const first = u?.name.split(" ")[0] ?? "";
          const chargeMsg = c
            ? [
                `Olá, ${first}! Seus itens do MLPB Japão 🇯🇵 chegaram na MLPB (caixa #${p.code}).`,
                "",
                `Frete internacional (sua parte): ${formatReais(c.freightCents)}`,
                `Imposto de importação (sua parte): ${formatReais(c.taxCents)}`,
                `${c.delivery === "RETIRADA" ? "Retirada em mãos" : c.delivery === "MOTO" ? "Entrega por moto" : "Frete nacional (Correios)"}: ${formatReais(c.nationalCents)}`,
                `*Total: ${formatReais(c.amountCents)}*`,
                "",
                cfg.pixKey ? `Pix: ${cfg.pixKey}` : "",
                `Detalhes em ${SITE}/japao/envios. Mande o comprovante por aqui que a gente já envia pra você!`,
              ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n")
            : "";
          const sentMsg = c
            ? c.delivery === "CORREIOS"
              ? `Olá, ${first}! Seus itens do MLPB Japão foram enviados pelos Correios. Rastreio: ${c.tracking} — ${correiosLink(c.tracking)}`
              : c.delivery === "MOTO"
                ? `Olá, ${first}! Seus itens do MLPB Japão saíram para entrega por moto. Em breve chegam aí!`
                : `Olá, ${first}! Seus itens do MLPB Japão estão prontos para retirada. Vamos combinar o melhor horário?`
            : "";
          return (
            <div key={uid} className="card space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {u?.name ?? uid} <span className="text-xs font-normal text-slate-500">{mine.reduce((s, i) => s + i.weightG, 0)} g · {JP_DELIVERY_LABEL[c?.delivery ?? customers.find((x) => x.userId === uid)?.delivery ?? ""] ?? ""}</span>
                </p>
                {c && <Badge tone={DELIVERY_TONE[c.deliveryStatus]}>{c.deliveryStatus === "ENVIADO" ? jpDeliverySentLabel(c.delivery) : JP_DELIVERY_STATUS_LABEL[c.deliveryStatus]}</Badge>}
              </div>
              {u && (
                <p className="text-xs text-slate-500">
                  {u.phone} · {u.street}, {u.number}{u.complement ? ` - ${u.complement}` : ""} · {u.neighborhood} · {u.city}/{u.state} · CEP {u.cep}
                </p>
              )}
              {c && (
                <div className="space-y-2 rounded-lg border border-slate-200 p-2 text-sm">
                  <p>
                    Frete {formatReais(c.freightCents)} + imposto {formatReais(c.taxCents)} + nacional {formatReais(c.nationalCents)} = <strong>{formatReais(c.amountCents)}</strong>{" "}
                    {c.paidAt ? <Badge tone="green">{cardRefs.has(c.id) ? `Pago no cartão (taxa ${formatReais(cardRefs.get(c.id)!)})` : "Pago"}</Badge> : <Badge tone="amber">Pendente</Badge>}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {c.deliveryStatus === "PENDENTE" && (
                      <form action={chargePaidAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="paid" value={c.paidAt ? "0" : "1"} />
                        <button className="btn-outline px-2 py-1 text-xs">{c.paidAt ? "Desfazer pagamento" : "Confirmar Pix"}</button>
                      </form>
                    )}
                    {!c.paidAt && u?.phone && <a href={whatsappLinkTo(u.phone, chargeMsg)} target="_blank" rel="noreferrer" className="btn-whats px-2 py-1 text-xs">WhatsApp: enviar cobrança</a>}
                    {c.paidAt && c.deliveryStatus === "PENDENTE" && (
                      <DeliverForm id={c.id} step="enviar" delivery={c.delivery} label={c.delivery === "CORREIOS" ? "Enviado pelos Correios" : c.delivery === "MOTO" ? "Saiu para entrega (moto)" : "Pronto para retirada"} />
                    )}
                    {c.deliveryStatus === "ENVIADO" && <DeliverForm id={c.id} step="entregue" delivery={c.delivery} label="✓ Entregue" />}
                    {c.deliveryStatus !== "PENDENTE" && <DeliverForm id={c.id} step="voltar" delivery={c.delivery} label="voltar um passo" />}
                    {c.deliveryStatus === "ENVIADO" && u?.phone && <a href={whatsappLinkTo(u.phone, sentMsg)} target="_blank" rel="noreferrer" className="btn-whats px-2 py-1 text-xs">WhatsApp: avisar envio</a>}
                  </div>
                  {c.tracking && <p className="text-xs">Rastreio: <a href={correiosLink(c.tracking)} target="_blank" rel="noreferrer" className="font-mono text-brand underline">{c.tracking}</a></p>}
                </div>
              )}
              {mine.map((i) => (
                <div key={i.id} className="flex items-center gap-2 text-sm">
                  <JpPhoto src={i.photo} className="h-8 w-8" />
                  <Link href={`/admin/japao/itens/${i.id}`} className="min-w-0 flex-1 truncate hover:text-brand">{i.name} <span className="text-slate-500">· {JP_CONDITION_LABEL[i.condition]} · {i.weightG} g</span></Link>
                  {p.status === "ABERTO" && (
                    <form action={removeFromPackageAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="itemId" value={i.id} /><button className="text-xs text-red-300 hover:underline">Tirar</button></form>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </section>
      {p.status === "ABERTO" && (
        <form action={deletePackageAction}><input type="hidden" name="id" value={id} /><button className="text-sm text-red-300 hover:underline">Desfazer caixa (itens voltam a ficar guardados)</button></form>
      )}
    </div>
  );
}
