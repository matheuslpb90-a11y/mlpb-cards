import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Política de Privacidade — MLPB Japão" };

// TEXTO PROVISÓRIO: substituir pelo texto final revisado antes de divulgar o serviço.
export default function JpPrivacidade() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 leading-relaxed">
      <p className="rounded-lg border border-amber-700 bg-amber-950/50 p-3 text-sm text-amber-200">Texto provisório. A versão final desta política será publicada em breve.</p>
      <h1 className="text-2xl font-bold">Política de Privacidade — MLPB Japão (LGPD)</h1>
      <p className="text-sm text-slate-500">Versão 1 · última atualização: dezembro de 2026</p>
      <p>Esta política complementa a <Link href="/privacidade" className="text-brand hover:underline">Política de Privacidade</Link> da MLPB Cards e explica como tratamos seus dados no serviço de encomenda do Japão, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>

      <h2 className="text-lg font-bold">1. Dados que coletamos</h2>
      <p>[Texto provisório] Nome, CPF, WhatsApp, e-mail, endereço completo, os pedidos e fotos que você envia e o histórico de compras e pagamentos.</p>

      <h2 className="text-lg font-bold">2. Para que usamos</h2>
      <p>[Texto provisório] Para cotar e comprar os itens, fazer o envio internacional e nacional, emitir declarações exigidas na importação e falar com você sobre seus pedidos.</p>

      <h2 className="text-lg font-bold">3. Com quem compartilhamos</h2>
      <p>[Texto provisório] Apenas com quem participa da entrega: a compradora no Japão, transportadoras, Correios e a Receita Federal, quando exigido.</p>

      <h2 className="text-lg font-bold">4. Seus direitos</h2>
      <p>[Texto provisório] Você pode pedir acesso, correção, exportação ou exclusão dos seus dados, e revogar este consentimento, falando com a MLPB Cards pelo WhatsApp da loja. Dados ligados a compras podem ser mantidos pelo prazo exigido por lei.</p>
    </article>
  );
}
