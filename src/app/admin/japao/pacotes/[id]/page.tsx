import Link from "next/link";
import { notFound } from "next/navigation";
import { asAdmin, getJpConfig } from "@/lib/jp/db";
import { usersById } from "@/lib/jp/admin-data";
import { correiosLink, formatCpf, formatReais, JP_CONDITION_LABEL, JP_PACKAGE_LABEL, MINHAS_IMPORTACOES_URL } from "@/lib/jp/format";
import { jpShipEstimate } from "@/lib/jp/pricing";
import { whatsappLinkTo } from "@/lib/whatsapp";
import { Badge, JpPhoto, PKG_TONE, Timeline } from "@/components/jp/JpBits";
import { DispatchForm, FreightForm } from "../../forms";
import { adminCpfConfirmAction, chargePaidAction, deletePackageAction, markReminderAction, packageStatusAction, removeFromPackageAction } from "../../actions";

export const dynamic = "force-dynamic";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.mlpbcards.com.br";
const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function JpPacote({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cfg = await getJpConfig();
  const data = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p) return null;
    return {
      p,
      items: await tx.jpItem.findMany({ where: { packageId: id }, orderBy: [{ userId: "asc" }, { createdAt: "asc" }] }),
      charges: await tx.jpShipCharge.findMany({ where: { packageId: id } }),
    };
  });
  if (!data) notFound();
  const { p, items, charges } = data;
  const users = await usersById([p.receiverId, ...items.map((i) => i.userId)]);
  const rcv = users.get(p.receiverId);
  const byUser = [...new Set(items.map((i) => i.userId))];
  const totalW = items.reduce((s, i) => s + i.weightG, 0);
  const allPaid = charges.length > 0 && charges.every((c) => c.paidAt);
  const hoursSince = p.sentAt ? (Date.now() - p.sentAt.getTime()) / 3600_000 : 0;

  const remindText = rcv
    ? [
        `Olá, ${rcv.name.split(" ")[0]}! Lembrete MLPB Japão 🇯🇵`,
        "",
        `⚠️ AÇÃO OBRIGATÓRIA: cadastre o CPF no Minhas Importações dos Correios para o pacote #${p.code}.`,
        `Rastreio: ${p.tracking}`,
        `CPF do destinatário: ${formatCpf(p.recipientCpf)}`,
        "",
        `1) Entre em ${MINHAS_IMPORTACOES_URL} com a sua conta gov.br`,
        "2) Vá em Minhas Importações e informe o rastreio e o CPF",
        "3) Pague o imposto quando a cobrança aparecer",
        "",
        "Se o CPF não for cadastrado, a mercadoria pode ser devolvida ao Japão ou perdida. A MLPB não se responsabiliza por isso.",
        `Depois, clique em "Já cadastrei o CPF" em ${SITE}/japao/envios`,
      ].join("\n")
    : "";

  return (
    <div className="space-y-4">
      <Link href="/admin/japao/pacotes" className="text-sm text-brand hover:underline">← Envios</Link>
      <section className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Pacote #{p.code} {p.groupId ? "· 👥 envio em grupo" : "· individual"}</h2>
          <Badge tone={PKG_TONE[p.status]}>{JP_PACKAGE_LABEL[p.status]}</Badge>
        </div>
        <Timeline status={p.status} />
        <div className="rounded-lg border border-slate-200 p-3 text-sm">
          <p className="font-semibold">Recebedor (nome, endereço e CPF do pacote)</p>
          {rcv ? (
            <p className="text-slate-600">
              {rcv.name} · CPF {formatCpf(rcv.cpf)} · {rcv.phone}
              <br />
              {rcv.street}, {rcv.number}{rcv.complement ? ` - ${rcv.complement}` : ""} · {rcv.neighborhood} · {rcv.city}/{rcv.state} · CEP {rcv.cep}
            </p>
          ) : <p className="text-slate-500">—</p>}
        </div>
        <p className="text-sm text-slate-500">{items.length} item(ns) · peso estimado {totalW.toLocaleString("pt-BR")} g · frete estimado {formatReais(jpShipEstimate(totalW, cfg.costPerGram))}</p>

        {(p.status === "ABERTO" || p.status === "COBRANDO") && (
          <FreightForm id={p.id} current={p.shipTotalCents} estimate={jpShipEstimate(totalW, cfg.costPerGram)} />
        )}

        {charges.length > 0 && (
          <div className="space-y-1 text-sm">
            <p className="font-semibold">Frete por cliente (rateio pelo peso)</p>
            {charges.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">{users.get(c.userId)?.name ?? c.userId} · {c.weightG} g · <strong>{formatReais(c.amountCents)}</strong></span>
                {c.paidAt ? <Badge tone="green">Pago</Badge> : <Badge tone="amber">Pendente</Badge>}
                {p.status === "COBRANDO" && (
                  <form action={chargePaidAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="paid" value={c.paidAt ? "0" : "1"} />
                    <button className="btn-outline px-2 py-1 text-xs">{c.paidAt ? "Desfazer" : "Confirmar Pix"}</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        {p.status === "COBRANDO" && (allPaid ? <DispatchForm id={p.id} cpf={rcv?.cpf ?? ""} /> : <p className="text-sm text-amber-300">Despacho liberado só depois que todos pagarem o frete.</p>)}

        {p.tracking && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
            <p>
              Rastreio <a href={correiosLink(p.tracking)} target="_blank" rel="noreferrer" className="font-mono text-brand underline">{p.tracking}</a> · CPF {formatCpf(p.recipientCpf)} · enviado {p.sentAt && fmt(p.sentAt)}
            </p>
            <p>
              Cadastro do CPF no Minhas Importações:{" "}
              {p.cpfConfirmedAt ? <Badge tone="green">{rcv?.name.split(" ")[0]} confirmou em {fmt(p.cpfConfirmedAt)}</Badge> : <Badge tone="red">{rcv?.name.split(" ")[0]} ainda não confirmou</Badge>}
              <form action={adminCpfConfirmAction} className="ml-2 inline">
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="on" value={p.cpfConfirmedAt ? "0" : "1"} />
                <button className="text-xs text-slate-500 underline">{p.cpfConfirmedAt ? "desmarcar" : "marcar como confirmado"}</button>
              </form>
            </p>
            {!p.cpfConfirmedAt && rcv?.phone && (
              <div className="flex flex-wrap items-center gap-2">
                {(["24", "72"] as const).map((h) => {
                  const done = h === "24" ? p.remind24At : p.remind72At;
                  const due = hoursSince >= Number(h);
                  return (
                    <span key={h} className="flex items-center gap-1">
                      <a href={whatsappLinkTo(rcv.phone, remindText)} target="_blank" rel="noreferrer" className={`btn-whats px-2 py-1 text-xs ${due && !done ? "" : "opacity-60"}`}>
                        Lembrete {h}h {done ? "✓" : due ? "(agora)" : `(em ${Math.ceil(Number(h) - hoursSince)}h)`}
                      </a>
                      {!done && (
                        <form action={markReminderAction}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="which" value={h} />
                          <button className="text-xs text-slate-500 underline">marcar enviado</button>
                        </form>
                      )}
                    </span>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {(["ENVIADO", "NO_BRASIL", "ENTREGUE"] as const).filter((s) => s !== p.status).map((s) => (
                <form key={s} action={packageStatusAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="status" value={s} />
                  <button className="btn-outline px-2 py-1 text-xs">→ {JP_PACKAGE_LABEL[s]}</button>
                </form>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold">Itens por participante</h3>
        {byUser.map((uid) => {
          const u = users.get(uid);
          const mine = items.filter((i) => i.userId === uid);
          const ch = charges.find((c) => c.userId === uid);
          const status = `Pacote #${p.code}: ${JP_PACKAGE_LABEL[p.status]}.${ch ? ` Seu frete: ${formatReais(ch.amountCents)}${ch.paidAt ? " (pago)" : " — pague pelo Pix em " + SITE + "/japao/envios"}.` : ""}${p.tracking ? ` Rastreio: ${p.tracking}` : ""}`;
          return (
            <div key={uid} className="card space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{u?.name ?? uid} {uid === p.receiverId && <Badge tone="orange">recebedor</Badge>} <span className="text-xs font-normal text-slate-500">{mine.reduce((s, i) => s + i.weightG, 0)} g</span></p>
                {u?.phone && <a href={whatsappLinkTo(u.phone, `Olá, ${u.name.split(" ")[0]}! ${status}`)} target="_blank" rel="noreferrer" className="btn-whats px-2 py-1 text-xs">WhatsApp: avisar status</a>}
              </div>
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
      {(p.status === "ABERTO" || p.status === "COBRANDO") && !charges.some((c) => c.paidAt) && (
        <form action={deletePackageAction}><input type="hidden" name="id" value={id} /><button className="text-sm text-red-300 hover:underline">Desfazer pacote (itens voltam a ficar guardados)</button></form>
      )}
    </div>
  );
}
