import { asAdmin } from "@/lib/jp/db";
import { usersById } from "@/lib/jp/admin-data";
import { ManualForm } from "../forms";

export const dynamic = "force-dynamic";

export default async function JpCompraManual() {
  const profiles = await asAdmin((tx) => tx.jpProfile.findMany({ select: { userId: true } }));
  const users = await usersById(profiles.map((p) => p.userId));
  const customers = [...users.values()].sort((a, b) => a.name.localeCompare(b.name)).map((u) => ({ id: u.id, label: `${u.name} — ${u.email}` }));
  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">Lançar compra manual para um cliente</h2>
      {customers.length === 0 ? <p className="text-sm text-slate-500">Nenhum cliente fez o cadastro do MLPB Japão ainda.</p> : <ManualForm customers={customers} />}
    </section>
  );
}
