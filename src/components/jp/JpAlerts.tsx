import Link from "next/link";
import { clientAlerts } from "@/lib/jp/client-data";
import { formatReais } from "@/lib/jp/format";

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** Avisos do topo: cobrança de envio pendente e lista de envio aberta. */
export async function JpAlerts({ userId }: { userId: string }) {
  const { charges, list } = await clientAlerts(userId);
  const total = charges.reduce((s, c) => s + c.amountCents, 0);
  return (
    <>
      {charges.length > 0 && (
        <Link href="/japao/envios" role="alert" className="block rounded-xl border-2 border-amber-500 bg-amber-950/70 p-3 text-sm text-amber-50">
          💰 <strong>Seus itens chegaram na MLPB!</strong> Pague o envio ({formatReais(total)}) para a gente mandar pra você.
        </Link>
      )}
      {list[0] && (
        <Link href="/japao/envios" className="block rounded-xl border border-brand bg-brand/10 p-3 text-sm">
          📦 <strong>Lista de envio aberta até {fmt(list[0].closesAt)}</strong> — {list[0].joined ? "você já está inscrito, pode revisar seus itens." : "escolha os itens que quer receber nesta semana."}
        </Link>
      )}
    </>
  );
}
