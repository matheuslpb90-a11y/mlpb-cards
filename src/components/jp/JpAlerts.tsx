import Link from "next/link";
import { clientAlerts } from "@/lib/jp/client-data";
import { formatCpf, MINHAS_IMPORTACOES_URL } from "@/lib/jp/format";
import { confirmCpfAction } from "@/app/japao/actions";

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** Alerta vermelho fixo (CPF no Minhas Importações) e aviso da lista de envio aberta. */
export async function JpAlerts({ userId }: { userId: string }) {
  const { cpf, list } = await clientAlerts(userId);
  return (
    <>
      {cpf.map((p) => (
        <section key={p.id} role="alert" className="sticky top-16 z-20 space-y-2 rounded-xl border-2 border-red-600 bg-red-950 p-4 text-red-50 shadow-lg">
          <p className="text-base font-extrabold">⚠️ AÇÃO OBRIGATÓRIA: cadastre o CPF no Minhas Importações dos Correios</p>
          <p className="text-sm">
            Pacote #{p.code} · Rastreio <strong className="font-mono">{p.tracking}</strong> · CPF do destinatário <strong>{formatCpf(p.recipientCpf)}</strong>
          </p>
          <ol className="list-decimal space-y-0.5 pl-5 text-sm">
            <li>Entre no site dos Correios com a sua conta gov.br.</li>
            <li>Vá em <strong>Minhas Importações</strong>.</li>
            <li>Informe o código de rastreio e o CPF acima.</li>
            <li>Pague o imposto quando a cobrança aparecer.</li>
          </ol>
          <p className="text-sm font-semibold">Se o CPF não for cadastrado, a mercadoria pode ser devolvida ao Japão ou perdida. A MLPB não se responsabiliza por isso.</p>
          <div className="flex flex-wrap gap-2">
            <a href={MINHAS_IMPORTACOES_URL} target="_blank" rel="noreferrer" className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-red-700">Abrir Minhas Importações ↗</a>
            <form action={confirmCpfAction}>
              <input type="hidden" name="id" value={p.id} />
              <button className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold">Já cadastrei o CPF</button>
            </form>
          </div>
        </section>
      ))}
      {list[0] && (
        <Link href="/japao/envios" className="block rounded-xl border border-brand bg-brand/10 p-3 text-sm">
          📦 <strong>Lista de envio aberta até {fmt(list[0].closesAt)}</strong> — {list[0].joined ? "você já está inscrito, pode revisar seus itens." : "escolha os itens que quer receber nesta semana."}
        </Link>
      )}
    </>
  );
}
