import Link from "next/link";
import { asAdmin } from "@/lib/jp/db";
import { jpWhatsLink, usersById } from "@/lib/jp/admin-data";
import { formatReais, jpBalance } from "@/lib/jp/format";

export const dynamic = "force-dynamic";

export default async function JpClientes() {
  const [profiles, items] = await asAdmin(async (tx) => [await tx.jpProfile.findMany({ orderBy: { createdAt: "desc" } }), await tx.jpItem.findMany({ orderBy: { createdAt: "desc" } })]);
  const users = await usersById(profiles.map((p) => p.userId));
  return (
    <div className="space-y-3">
      {profiles.length === 0 && <p className="card p-4 text-sm text-slate-500">Nenhum cliente cadastrado no MLPB Japão ainda.</p>}
      {profiles.map((p) => {
        const u = users.get(p.userId);
        if (!u) return null;
        const mine = items.filter((i) => i.userId === p.userId);
        const { paid, pending } = jpBalance(mine);
        const active = mine.filter((i) => i.status !== "ENTREGUE");
        return (
          <div key={p.userId} className="card flex flex-wrap items-center justify-between gap-3 p-3">
            <div>
              <p className="font-semibold">{u.name} <span className="text-xs font-normal text-slate-500">{u.email} · {u.city}/{u.state}</span></p>
              <p className="text-sm text-slate-500">
                {mine.length} item(ns) · pago {formatReais(paid)} · {pending > 0 ? <span className="text-amber-300">pendente {formatReais(pending)}</span> : <span className="text-green-300">tudo pago</span>} · aceitou os termos em {p.termsAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
              </p>
            </div>
            <div className="flex gap-2">
              <Link href={`/admin/japao/itens?cliente=${p.userId}`} className="btn-outline px-2 py-1 text-xs">Itens</Link>
              {u.phone && <a href={jpWhatsLink(u, active.length ? active : mine, pending > 0 ? `Pagamento pendente: ${formatReais(pending)}.` : "")} target="_blank" rel="noreferrer" className="btn-whats px-2 py-1 text-xs">WhatsApp</a>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
