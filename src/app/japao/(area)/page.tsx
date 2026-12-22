import { requireUser } from "@/lib/auth";
import { getJpPublicConfig } from "@/lib/jp/db";
import { clientRequests } from "@/lib/jp/client-data";
import { formatReais, JP_CONDITION_LABEL, JP_REQUEST_LABEL } from "@/lib/jp/format";
import { CopyText } from "@/components/admin/CopyText";
import { Badge, JpPhoto, PriceTag, REQUEST_TONE } from "@/components/jp/JpBits";
import { JpRequestForm } from "@/components/jp/JpRequestForm";
import { answerQuoteAction } from "../actions";

export const metadata = { title: "Comprar — MLPB Japão" };

export default async function JpComprar() {
  const user = await requireUser("/japao");
  const [requests, cfg] = await Promise.all([clientRequests(user.id), getJpPublicConfig()]);
  const order: Record<string, number> = { COTADO: 0, ACEITO: 1, AGUARDANDO: 2, RECUSADO: 3 };
  requests.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || +b.createdAt - +a.createdAt);

  return (
    <div className="space-y-4">
      <JpRequestForm />
      <section className="space-y-3">
        <h2 className="font-semibold">Minhas cotações</h2>
        {requests.length === 0 && <p className="card p-4 text-sm text-slate-500">Você ainda não fez nenhum pedido. Toque em “Fazer pedido” para começar.</p>}
        {requests.map((r) => {
          const photos = JSON.parse(r.photosJson || "[]") as string[];
          const quoted = r.status === "COTADO" || r.status === "ACEITO";
          return (
            <article key={r.id} className="card space-y-3 p-4">
              <div className="flex gap-3">
                <JpPhoto src={r.photo || photos[0]} className="h-16 w-16" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold leading-snug">{r.title || r.description}</p>
                    <Badge tone={REQUEST_TONE[r.status]}>{JP_REQUEST_LABEL[r.status] ?? r.status}</Badge>
                  </div>
                  {r.title && <p className="line-clamp-2 text-xs text-slate-500">{r.description}</p>}
                  {quoted && <p className="text-xs text-slate-500">{JP_CONDITION_LABEL[r.condition] ?? r.condition} · {r.quantity} carta(s)</p>}
                  <p className="text-xs text-slate-500">Pedido em {r.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
                </div>
              </div>
              {quoted && <PriceTag priceCents={r.priceCents} savingsCents={r.savingsCents} savingsPct={r.savingsPct} />}
              {r.quoteNote && quoted && <p className="text-sm text-slate-700">💬 {r.quoteNote}</p>}
              {r.status === "COTADO" && (
                <div className="flex gap-2">
                  <form action={answerQuoteAction} className="flex-1">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="accept" />
                    <button className="btn-primary w-full">Aceitar</button>
                  </form>
                  <form action={answerQuoteAction} className="flex-1">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="refuse" />
                    <button className="btn-outline w-full">Recusar</button>
                  </form>
                </div>
              )}
              {r.status === "ACEITO" &&
                (r.paid ? (
                  <p className="rounded-lg border border-green-800 bg-green-950/50 p-3 text-sm font-semibold text-green-300">Pagamento confirmado ✓ — acompanhe em Pedidos.</p>
                ) : (
                  <div className="space-y-2 rounded-lg border border-amber-700 bg-amber-950/40 p-3 text-sm">
                    <p>Valor a pagar: <strong className="text-base text-amber-200">{formatReais(r.priceCents)}</strong></p>
                    {cfg.pixKey ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span>Chave Pix:</span>
                        <code className="break-all rounded bg-black/40 px-2 py-1 text-brand-amber">{cfg.pixKey}</code>
                        <CopyText text={cfg.pixKey} label="📋 Copiar chave Pix" />
                      </div>
                    ) : (
                      <p className="text-slate-500">A chave Pix será informada pela loja.</p>
                    )}
                    <p className="text-xs text-slate-500">Depois de pagar, mande o comprovante no WhatsApp da loja. A confirmação é feita manualmente.</p>
                    {cfg.cardOn && <a href="/japao/pedidos" className="text-sm text-brand underline">💳 Prefere cartão de crédito? Pague em Pedidos (com taxa do cartão).</a>}
                  </div>
                ))}
            </article>
          );
        })}
      </section>
    </div>
  );
}
