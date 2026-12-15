import Link from "next/link";
import { db } from "@/lib/db";
import { LEILOMANIA_REF_DEFAULT, extImages } from "@/lib/leilomania";
import { ExternalAuctionsEditor } from "./Editor";
import { NotifyToggle } from "./NotifyToggle";
import { WebhookBox } from "./WebhookBox";
import { LM_EVENT_TYPES, getLmHookConfig, getLmHookRecent } from "@/lib/leilomania-webhook";
import { siteUrl } from "@/lib/orders";
import { fmtDate } from "@/lib/auctions";

export const dynamic = "force-dynamic";

export default async function LeilomaniaAdmin() {
  const [list, profile, refUrl, notify, hook, hookLast, recent] = await Promise.all([
    db.externalAuction.findMany({ orderBy: { startsAt: "desc" }, take: 100 }),
    db.setting.findUnique({ where: { key: "leilomaniaUrl" } }),
    db.setting.findUnique({ where: { key: "leilomaniaRefUrl" } }),
    db.setting.findUnique({ where: { key: "lmNotify" } }),
    getLmHookConfig(),
    db.setting.findUnique({ where: { key: "lmWebhookLastAt" } }),
    getLmHookRecent(),
  ]);
  const typeLabel = (t: string) => LM_EVENT_TYPES.find((x) => x.key === t)?.label ?? (t === "reminder" ? "⏰ Lembrete" : t || "?");
  return (
    <div className="space-y-4">
      <Link href="/admin/leiloes" className="text-sm text-slate-500 hover:text-white">← Leilões</Link>
      <h1 className="text-2xl font-bold">🟣 Leilões na Leilomania</h1>
      <p className="rounded-lg bg-green-950/40 p-3 text-sm text-green-200">✅ <strong>Automático:</strong> seus leilões ativos e agendados na Leilomania (com as fotos das cartas) já aparecem sozinhos no site, puxados da Leilomania a cada 2 minutos. Não precisa cadastrar nada aqui.</p>
      <WebhookBox
        url={`${siteUrl()}/api/webhooks/leilomania`}
        apiKey={hook.key}
        types={hook.types}
        tagEveryone={hook.tagEveryone}
        lastAt={hookLast?.value ? fmtDate(new Date(hookLast.value)) : ""}
        options={LM_EVENT_TYPES.map((t) => ({ key: t.key, label: t.label }))}
      />
      {hook.key && (
        <div className="rounded-lg border border-slate-800 p-3 text-sm">
          <p className="mb-2 font-semibold">📬 Últimos avisos recebidos da Leilomania</p>
          {recent.length === 0 ? (
            <p className="text-slate-500">Nenhum aviso registrado ainda (o registro começou agora; aparece aqui no próximo lance).</p>
          ) : (
            <ul className="space-y-1">
              {recent.map((e, i) => (
                <li key={i} className="flex flex-wrap gap-x-2">
                  <span className="text-slate-500">{fmtDate(new Date(e.at))}</span>
                  <span>{typeLabel(e.type)}</span>
                  <span className={e.status === "enviado" ? "text-green-400" : e.status === "erro" ? "text-red-400" : "text-amber-300"}>
                    {e.status === "enviado" ? "✅ enviado ao grupo" : e.status === "erro" ? "❌ não enviou" : "⏭️ ignorado"}
                  </span>
                  {e.status !== "enviado" && <span className="text-slate-400">— {e.detail}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!hook.key && <NotifyToggle on={notify?.value !== "off"} />}
      <p className="text-sm text-slate-500">O formulário abaixo é só para casos especiais (ex.: um leilão privado ou de outra conta). Se cadastrar à mão um leilão que já vem automático, o site mostra só um.</p>
      <ExternalAuctionsEditor
        profileUrl={profile?.value ?? ""}
        refUrl={refUrl?.value || LEILOMANIA_REF_DEFAULT}
        items={list.map((a) => ({
          id: a.id, title: a.title, description: a.description, url: a.url, imageUrl: a.imageUrl, images: extImages(a), visible: a.visible,
          startsAt: toLocal(a.startsAt), endsAt: toLocal(a.endsAt),
        }))}
      />
    </div>
  );
}

/** Data para o campo datetime-local, no horário de Brasília. */
function toLocal(d: Date) {
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
  return p.replace(" ", "T");
}
