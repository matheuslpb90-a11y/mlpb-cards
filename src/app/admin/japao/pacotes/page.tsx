import Link from "next/link";
import { asAdmin, getJpConfig } from "@/lib/jp/db";
import { usersById } from "@/lib/jp/admin-data";
import { formatReais, JP_DELIVERY_LABEL, JP_PACKAGE_LABEL } from "@/lib/jp/format";
import { jpShipEstimate } from "@/lib/jp/pricing";
import { Badge, PKG_TONE } from "@/components/jp/JpBits";
import { OpenListForm } from "../forms";
import { closeListAction, updateListAction } from "../actions";

export const dynamic = "force-dynamic";

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
/** valor para <input type="datetime-local"> no horário de Brasília */
const local = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 16);

export default async function JpEnvios() {
  const cfg = await getJpConfig();
  const data = await asAdmin(async (tx) => {
    const list = await tx.jpShipList.findFirst({ where: { status: "ABERTA" } });
    return {
      list,
      listItems: list ? await tx.jpListItem.findMany({ where: { listId: list.id } }) : [],
      entries: list ? await tx.jpShipEntry.findMany({ where: { listId: list.id } }) : [],
      waiting: await tx.jpItem.count({ where: { status: "ARMAZEM", packageId: null } }),
      pkgs: await tx.jpPackage.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
      sums: await tx.jpItem.groupBy({ by: ["packageId"], where: { packageId: { not: null } }, _count: true, _sum: { weightG: true } }),
    };
  });
  const allCharges = await asAdmin((tx) => tx.jpShipCharge.findMany());
  const users = await usersById([...data.listItems.map((l) => l.userId), ...allCharges.map((c) => c.userId)]);
  const { list } = data;
  const nextFriday = new Date(Date.now() + ((5 - new Date().getDay() + 7) % 7 || 7) * 86400_000);
  nextFriday.setUTCHours(21, 0, 0, 0); // 18:00 em Brasília

  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Lista de envio da semana</h2>
        {!list ? (
          <>
            <p className="text-sm text-slate-500">Ao abrir, ficam congelados os itens que já chegaram no fornecedor ({data.waiting} agora). Só eles podem entrar no envio desta semana.</p>
            <OpenListForm suggested={local(nextFriday)} />
          </>
        ) : (
          <>
            <p className="text-sm">
              <Badge tone="green">Aberta</Badge> até <strong>{fmt(list.closesAt)}</strong>
              {list.closesAt < new Date() && <span className="text-amber-300"> · prazo encerrado, feche a lista</span>} · {data.listItems.length} item(ns) elegível(is) ·{" "}
              {data.entries.length} cliente(s) inscrito(s)
            </p>
            <div className="space-y-1 text-sm">
              {[...new Set(data.listItems.map((l) => l.userId))].map((uid) => {
                const mine = data.listItems.filter((l) => l.userId === uid);
                const e = data.entries.find((x) => x.userId === uid);
                return (
                  <p key={uid}>
                    <strong>{users.get(uid)?.name ?? uid}</strong> — {mine.filter((m) => m.selected).length}/{mine.length} marcados ·{" "}
                    {!e ? <span className="text-slate-500">não se inscreveu</span> : <>{e.shared ? "caixa compartilhada" : "caixa só dele"} · {JP_DELIVERY_LABEL[e.delivery] ?? e.delivery}</>}
                  </p>
                );
              })}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <form action={updateListAction} className="flex items-end gap-2 text-sm">
                <input type="hidden" name="id" value={list.id} />
                <div><label className="label">Mudar fechamento</label><input type="datetime-local" name="closesAt" defaultValue={local(list.closesAt)} className="input py-1" /></div>
                <button className="btn-outline py-1.5">Salvar</button>
              </form>
              <form action={closeListAction}>
                <input type="hidden" name="id" value={list.id} />
                <button className="btn-primary py-1.5">Fechar lista e montar caixas</button>
              </form>
            </div>
          </>
        )}
      </section>

      <h2 className="font-semibold">Caixas (Japão → MLPB → cliente)</h2>
      {data.pkgs.length === 0 && <p className="card p-4 text-sm text-slate-500">Nenhuma caixa ainda. Elas são montadas quando a lista de envio fecha: uma compartilhada com todos que escolheram compartilhar e uma para cada cliente que pediu caixa só dele.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {data.pkgs.map((p) => {
          const c = data.sums.find((x) => x.packageId === p.id);
          const ch = allCharges.filter((x) => x.packageId === p.id);
          const w = c?._sum.weightG ?? 0;
          return (
            <Link key={p.id} href={`/admin/japao/pacotes/${p.id}`} className="card space-y-1 p-4 hover:border-brand">
              <div className="flex items-center justify-between gap-2"><p className="font-bold">#{p.code} {p.shared ? "👥 compartilhada" : "👤 exclusiva"}</p><Badge tone={PKG_TONE[p.status]}>{JP_PACKAGE_LABEL[p.status]}</Badge></div>
              <p className="text-sm text-slate-500">{c?._count ?? 0} item(ns) · {w.toLocaleString("pt-BR")} g{ch.length ? ` · ${ch.map((x) => users.get(x.userId)?.name.split(" ")[0] ?? "?").join(", ")}` : ""}</p>
              <p className="text-sm text-slate-500">
                {ch.length
                  ? `Frete ${formatReais(p.shipTotalCents)} · imposto ${formatReais(p.taxTotalCents)} · pagos ${ch.filter((x) => x.paidAt).length}/${ch.length} · entregues ${ch.filter((x) => x.deliveryStatus === "ENTREGUE").length}/${ch.length}`
                  : `Frete estimado ${formatReais(jpShipEstimate(w, cfg.costPerGram))}`}
                {p.tracking && ` · ${p.tracking}`}
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
