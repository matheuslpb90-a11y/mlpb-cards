import { jpCardPaidRefs } from "@/lib/jp/card";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { asAdmin } from "@/lib/jp/db";
import { usersById } from "@/lib/jp/admin-data";
import { formatReais, JP_CONDITION_LABEL, JP_ITEM_LABEL, JP_ITEM_MANUAL, JP_ITEM_STATUS } from "@/lib/jp/format";
import { jpRealCost } from "@/lib/jp/pricing";
import { Badge, ITEM_TONE, JpPhoto } from "@/components/jp/JpBits";
import { bulkItemsAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function JpItens({ searchParams }: { searchParams: Promise<{ cliente?: string; status?: string; pago?: string }> }) {
  const cardRefs = await jpCardPaidRefs();
  const sp = await searchParams;
  const where: Prisma.JpItemWhereInput = {
    ...(sp.cliente ? { userId: sp.cliente } : {}),
    ...(sp.status && (JP_ITEM_STATUS as readonly string[]).includes(sp.status) ? { status: sp.status } : {}),
    ...(sp.pago === "sim" ? { paidAt: { not: null } } : sp.pago === "nao" ? { paidAt: null } : {}),
  };
  const [items, allUsers] = await asAdmin(async (tx) => [
    await tx.jpItem.findMany({ where, orderBy: { createdAt: "desc" }, take: 500 }),
    await tx.jpItem.findMany({ distinct: ["userId"], select: { userId: true } }),
  ]);
  const users = await usersById([...items.map((i) => i.userId), ...allUsers.map((u) => u.userId)]);
  const pkgs = await asAdmin((tx) => tx.jpPackage.findMany({ where: { id: { in: items.flatMap((i) => (i.packageId ? [i.packageId] : [])) } }, select: { id: true, code: true } }));
  const pkgCode = new Map(pkgs.map((p) => [p.id, p.code]));

  return (
    <div className="space-y-3">
      <form className="card flex flex-wrap items-end gap-2 p-3 text-sm">
        <div>
          <label className="label">Cliente</label>
          <select name="cliente" defaultValue={sp.cliente ?? ""} className="input py-1">
            <option value="">Todos</option>
            {allUsers.map((u) => <option key={u.userId} value={u.userId}>{users.get(u.userId)?.name ?? u.userId}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Status</label>
          <select name="status" defaultValue={sp.status ?? ""} className="input py-1">
            <option value="">Todos</option>
            {JP_ITEM_STATUS.map((s) => <option key={s} value={s}>{JP_ITEM_LABEL[s]}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Pagamento</label>
          <select name="pago" defaultValue={sp.pago ?? ""} className="input py-1">
            <option value="">Todos</option><option value="sim">Confirmado</option><option value="nao">Pendente</option>
          </select>
        </div>
        <button className="btn-outline py-1.5">Filtrar</button>
      </form>

      <form action={bulkItemsAction} className="space-y-2">
        <div className="card sticky top-16 z-10 flex flex-wrap items-center gap-2 p-2 text-sm">
          <span className="text-slate-500">Com os marcados:</span>
          <select name="op" className="input w-auto py-1" required defaultValue="">
            <option value="" disabled>Escolha a ação…</option>
            <option value="paid">✅ Confirmar pagamento</option>
            <option value="unpaid">↩️ Desfazer pagamento (só “A caminho”)</option>
            {JP_ITEM_MANUAL.map((s) => <option key={s} value={`status:${s}`}>Status → {JP_ITEM_LABEL[s]}</option>)}
            <option value="delete">🗑️ Excluir (só sem pagamento e sem pacote)</option>
          </select>
          <button className="btn-primary py-1.5">Aplicar</button>
          <span className="text-xs text-slate-500">“Chegou no fornecedor” só com pagamento confirmado. Daí em diante, o status segue a lista de envio e o pacote.</span>
        </div>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr className="border-b border-slate-200">
                <th className="p-2"></th><th className="p-2">Item</th><th className="p-2">Cliente</th><th className="p-2">Preço</th><th className="p-2">Custo</th><th className="p-2">Lucro</th><th className="p-2">Pagamento</th><th className="p-2">Status</th><th className="p-2">Pacote</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const c = jpRealCost(i);
                const profit = i.priceCents - c.costCents;
                return (
                  <tr key={i.id} className="border-b border-slate-200 last:border-0">
                    <td className="p-2"><input type="checkbox" name="ids" value={i.id} className="h-4 w-4 accent-[#ff7a00]" /></td>
                    <td className="p-2">
                      <Link href={`/admin/japao/itens/${i.id}`} className="flex items-center gap-2 hover:text-brand">
                        <JpPhoto src={i.photo} className="h-10 w-10" />
                        <span><span className="font-medium">{i.name}</span><br /><span className="text-xs text-slate-500">{JP_CONDITION_LABEL[i.condition]} · {i.quantity} carta(s) · {i.weightG} g</span></span>
                      </Link>
                    </td>
                    <td className="p-2">{users.get(i.userId)?.name ?? "—"}</td>
                    <td className="p-2 tabular-nums">{formatReais(i.priceCents)}{i.floorUsed && <span title="Trava de preço mínimo usada"> ⚠️</span>}{i.priceOverride && <span title="Preço manual"> ✍️</span>}</td>
                    <td className="p-2 tabular-nums">{formatReais(c.costCents)}</td>
                    <td className={`p-2 tabular-nums ${profit < 0 ? "text-red-300" : "text-green-300"}`}>{formatReais(profit)}<br /><span className="text-xs">{i.priceCents ? ((profit / i.priceCents) * 100).toFixed(1).replace(".", ",") : "0"}%</span></td>
                    <td className="p-2">{i.paidAt ? <Badge tone="green">{cardRefs.has(i.id) ? "Cartão ✓" : "Confirmado"}</Badge> : <Badge tone="amber">Pendente</Badge>}</td>
                    <td className="p-2"><Badge tone={ITEM_TONE[i.status]}>{JP_ITEM_LABEL[i.status]}</Badge></td>
                    <td className="p-2">{i.packageId ? <Link href={`/admin/japao/pacotes/${i.packageId}`} className="text-brand underline">#{pkgCode.get(i.packageId)}</Link> : "—"}</td>
                  </tr>
                );
              })}
              {items.length === 0 && <tr><td colSpan={9} className="p-4 text-center text-slate-500">Nenhum item.</td></tr>}
            </tbody>
          </table>
        </div>
      </form>
    </div>
  );
}
