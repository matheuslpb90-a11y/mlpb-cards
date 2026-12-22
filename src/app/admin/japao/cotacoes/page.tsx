/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { asAdmin } from "@/lib/jp/db";
import { usersById } from "@/lib/jp/admin-data";
import { formatReais, JP_REQUEST_LABEL } from "@/lib/jp/format";
import { whatsappLinkTo } from "@/lib/whatsapp";
import { Badge, REQUEST_TONE } from "@/components/jp/JpBits";
import { QuoteForm } from "../forms";
import { deleteRequestAction } from "../actions";

export const dynamic = "force-dynamic";

const TABS = ["AGUARDANDO", "COTADO", "ACEITO", "RECUSADO"];

export default async function JpCotacoes({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "AGUARDANDO" } = await searchParams;
  const st = TABS.includes(status) ? status : "AGUARDANDO";
  const [list, counts] = await asAdmin(async (tx) => [
    await tx.jpRequest.findMany({ where: { status: st }, orderBy: { createdAt: st === "AGUARDANDO" ? "asc" : "desc" }, take: 100 }),
    await tx.jpRequest.groupBy({ by: ["status"], _count: true }),
  ]);
  const users = await usersById(list.map((r) => r.userId));
  const n = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link key={t} href={`?status=${t}`} className={`rounded-full border px-3 py-1 text-sm font-semibold ${t === st ? "border-brand bg-brand text-gray-950" : "border-slate-300"}`}>
            {JP_REQUEST_LABEL[t]} {n(t)}
          </Link>
        ))}
      </div>
      {list.length === 0 && <p className="card p-4 text-sm text-slate-500">Nada aqui.</p>}
      {list.map((r) => {
        const u = users.get(r.userId);
        const photos = JSON.parse(r.photosJson || "[]") as string[];
        return (
          <article key={r.id} className="card space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{u?.name ?? "Cliente"} <span className="text-xs font-normal text-slate-500">{u?.email} · {r.createdAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span></p>
                <p className="whitespace-pre-wrap">{r.description}</p>
                {r.link && <a href={r.link} target="_blank" rel="noreferrer" className="break-all text-sm text-brand underline">{r.link}</a>}
                {r.note && <p className="text-sm text-slate-600">Obs.: {r.note}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={REQUEST_TONE[r.status]}>{JP_REQUEST_LABEL[r.status]}</Badge>
                {u?.phone && <a href={whatsappLinkTo(u.phone, `Olá, ${u.name.split(" ")[0]}! Sobre seu pedido no MLPB Japão: "${r.title || r.description.slice(0, 80)}"`)} target="_blank" rel="noreferrer" className="btn-whats px-2 py-1 text-xs">WhatsApp</a>}
              </div>
            </div>
            {photos.length > 0 && (
              <div className="flex gap-2">{photos.map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="h-20 w-20 rounded-lg object-cover" /></a>)}</div>
            )}
            {(r.status === "AGUARDANDO" || r.status === "COTADO") && (
              <details open={r.status === "AGUARDANDO"} className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer font-semibold">{r.status === "COTADO" ? `Cotado por ${formatReais(r.priceCents)} — editar cotação` : "Cotar"}</summary>
                <div className="mt-3"><QuoteForm id={r.id} d={r.status === "COTADO" ? r : { ...r, title: r.title || r.description.split("\n")[0].slice(0, 120), photo: r.photo || photos[0] || "" }} /></div>
              </details>
            )}
            {(r.status === "ACEITO" || r.status === "RECUSADO") && (
              <p className="text-sm text-slate-600">
                {r.title} · {formatReais(r.priceCents)}{r.floorUsed && " · ⚠️ trava de preço mínimo"}{r.priceOverride && " · preço manual"}
                {r.itemId && <> · <Link href={`/admin/japao/itens/${r.itemId}`} className="text-brand underline">ver item</Link></>}
              </p>
            )}
            {r.status !== "ACEITO" && (
              <form action={deleteRequestAction}><input type="hidden" name="id" value={r.id} /><button className="text-xs text-red-300 hover:underline">Excluir pedido</button></form>
            )}
          </article>
        );
      })}
    </div>
  );
}
