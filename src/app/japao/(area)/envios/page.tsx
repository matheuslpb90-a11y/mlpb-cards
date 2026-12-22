import { requireUser } from "@/lib/auth";
import { getJpPublicConfig } from "@/lib/jp/db";
import { clientItems, clientShipping } from "@/lib/jp/client-data";
import { correiosLink, formatCpf, formatReais, JP_CONDITION_LABEL, JP_PACKAGE_LABEL } from "@/lib/jp/format";
import { CopyText } from "@/components/admin/CopyText";
import { Badge, JpPhoto, PKG_TONE, Timeline } from "@/components/jp/JpBits";
import { JpShipForm } from "@/components/jp/JpShipForm";

export const metadata = { title: "Envios — MLPB Japão" };

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function JpEnvios() {
  const user = await requireUser("/japao/envios");
  const [items, ship, cfg] = await Promise.all([clientItems(user.id), clientShipping(user.id), getJpPublicConfig()]);
  const list = ship.lists[0];
  const frozen = list ? ship.listItems.filter((l) => l.listId === list.id) : [];
  const eligible = frozen.map((l) => ({ ...items.find((i) => i.id === l.itemId)!, selected: l.selected })).filter((i) => i.id && !i.packageId);
  const notYet = items.filter((i) => ["COMPRADO", "A_CAMINHO"].includes(i.status) || (list && i.status === "ARMAZEM" && !frozen.some((f) => f.itemId === i.id)));
  const stored = items.filter((i) => i.status === "ARMAZEM" && !i.packageId);
  const members = list?.groupId ? ship.members.filter((m) => m.groupId === list.groupId) : [];

  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Lista de envio da semana</h2>
        <p className="text-xs text-slate-500">O preço dos itens cobre só o item. O frete internacional é cobrado quando você pede o envio. O imposto você paga direto aos Correios, pelo Minhas Importações — a MLPB não cobra nem repassa imposto.</p>
        {!list ? (
          <p className="text-sm text-slate-600">Nenhuma lista aberta agora. {stored.length > 0 ? `Você tem ${stored.length} item(ns) guardado(s) no fornecedor para a próxima lista.` : ""}</p>
        ) : (
          <>
            <p className="rounded-lg bg-brand/10 p-2 text-sm font-semibold text-brand">Lista de envio aberta até {fmt(list.closesAt)}</p>
            {list.joined && (
              <p className="text-sm">
                ✅ Você está inscrito {list.groupId ? (list.isReceiver ? "como recebedor de um grupo" : `no grupo de ${list.receiverName}`) : "(envio individual)"}.
              </p>
            )}
            {list.isReceiver && list.groupCode && (
              <div className="space-y-1 rounded-lg border border-slate-200 p-3 text-sm">
                <p>
                  Código de convite: <strong className="font-mono text-lg">{list.groupCode}</strong> <CopyText text={list.groupCode} label="📋 Copiar" />
                </p>
                <p className="text-xs text-slate-500">Passe o código para quem vai enviar junto com você. O pacote vai no seu nome, endereço e CPF.</p>
                <p className="font-semibold">Participantes</p>
                {members.map((m) => (
                  <p key={m.firstName + m.isMe}>{m.firstName}{m.isReceiver ? " (recebedor)" : ""}{m.isMe ? " — você" : ""}: {m.itemCount} item(ns)</p>
                ))}
              </div>
            )}
            {eligible.length === 0 ? (
              <p className="text-sm text-slate-500">Você não tem itens no fornecedor nesta lista.</p>
            ) : (
              <JpShipForm
                listId={list.id}
                items={eligible}
                joined={list.joined}
                isReceiver={list.isReceiver && members.some((m) => !m.isMe)}
                mode={list.groupId ? (list.isReceiver ? "criar" : "entrar") : "solo"}
              />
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
        const charge = ship.charges.find((c) => c.packageId === p.id);
        const pm = p.isReceiver && p.groupId ? ship.members.filter((m) => m.groupId === p.groupId) : [];
        return (
          <article key={p.id} className="card space-y-4 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500">Pacote {p.isGroup ? `em grupo · recebedor: ${p.isReceiver ? "você" : p.receiverName}` : "individual"}</p>
                <p className="text-lg font-bold">#{p.code}</p>
                {p.tracking ? (
                  <a href={correiosLink(p.tracking)} target="_blank" rel="noreferrer" className="text-sm text-brand underline">📮 Rastreio: {p.tracking}</a>
                ) : (
                  <p className="text-sm text-slate-500">Rastreio ainda não informado</p>
                )}
                {p.isReceiver && p.recipientCpf && (
                  <p className="text-xs text-slate-500">CPF do destinatário: {formatCpf(p.recipientCpf)} · {p.cpfConfirmedAt ? "cadastro no Minhas Importações confirmado ✓" : "cadastro no Minhas Importações pendente"}</p>
                )}
              </div>
              <Badge tone={PKG_TONE[p.status] ?? "gray"}>{JP_PACKAGE_LABEL[p.status] ?? p.status}</Badge>
            </div>
            <Timeline status={p.status} />
            {charge && (
              <div className={`rounded-lg border p-3 text-sm ${charge.paidAt ? "border-green-800" : "border-amber-700"}`}>
                <p>
                  Seu frete neste pacote: <strong>{formatReais(charge.amountCents)}</strong>
                  {p.isGroup && <span className="text-xs text-slate-500"> (sua parte, pelo peso dos seus itens)</span>}
                </p>
                {charge.paidAt ? (
                  <p className="font-semibold text-green-400">Frete pago ✓</p>
                ) : (
                  <div className="mt-1 space-y-1">
                    <p>Pague por Pix e mande o comprovante no WhatsApp da loja. O pacote é despachado quando todos pagarem.</p>
                    {cfg.pixKey && (
                      <p className="flex flex-wrap items-center gap-2">
                        <code className="break-all rounded bg-black/40 px-2 py-1 text-brand-amber">{cfg.pixKey}</code> <CopyText text={cfg.pixKey} label="📋 Copiar chave Pix" />
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {pm.length > 0 && (
              <div className="text-sm">
                <p className="font-semibold">Participantes</p>
                {pm.map((m) => <p key={m.firstName + m.isMe} className="text-slate-600">{m.firstName}{m.isReceiver ? " (recebedor)" : ""}: {m.itemCount} item(ns)</p>)}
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
