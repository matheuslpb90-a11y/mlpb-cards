import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { formatBRL } from "@/lib/money";
import { walletBalance, walletHistory } from "@/lib/wallet";

export const dynamic = "force-dynamic";
export const metadata = { title: "Minha carteira — MLPB Cards" };

export default async function MyWallet() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/minha-conta/carteira");
  const [bal, hist] = await Promise.all([walletBalance(user.phone), walletHistory(user.phone)]);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/minha-conta" className="text-sm text-slate-400">← Minha conta</Link>
      <h1 className="text-2xl font-bold">💰 Minha carteira MLPB</h1>
      <div className="grid grid-cols-2 gap-3">
        <div className="card p-4 text-center"><p className="text-xs text-slate-500">Crédito</p><p className="text-3xl font-black text-green-300">{formatBRL(bal.credit)}</p></div>
        <div className="card p-4 text-center"><p className="text-xs text-slate-500">Fretes grátis</p><p className="text-3xl font-black">🚚 {bal.frete}</p></div>
      </div>
      <p className="text-sm text-slate-500">Use o crédito ao pagar um invoice de leilão ou uma compra no site (aparece o botão “Usar meu crédito”). O frete grátis você usa ao pedir o envio da sua caixa ou numa compra com envio.</p>
      <section className="card space-y-1 p-4 text-sm">
        <p className="font-bold">Histórico</p>
        {hist.map((h) => (
          <div key={h.id} className="flex gap-3 border-b border-slate-800 py-1.5">
            <span className="w-24 text-xs text-slate-500">{h.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
            <span className="flex-1">{h.reason}</span>
            <b className={h.amount > 0 ? "text-green-300" : "text-slate-400"}>{h.kind === "CREDITO" ? `${h.amount > 0 ? "+" : "−"} ${formatBRL(Math.abs(h.amount))}` : `${h.amount > 0 ? "+" : "−"}${Math.abs(h.amount)} 🚚`}</b>
          </div>
        ))}
        {!hist.length && <p className="text-slate-500">Nenhuma movimentação ainda. Participe da Pokédex MLPB e dos eventos para ganhar crédito! 🏆</p>}
      </section>
    </div>
  );
}
