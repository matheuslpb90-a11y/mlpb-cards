import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Termos do serviço de encomenda — MLPB Japão" };

// TEXTO PROVISÓRIO: substituir pelo texto final revisado antes de divulgar o serviço.
export default function JpTermos() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 leading-relaxed">
      <p className="rounded-lg border border-amber-700 bg-amber-950/50 p-3 text-sm text-amber-200">Texto provisório. A versão final destes termos será publicada em breve.</p>
      <h1 className="text-2xl font-bold">Termos do serviço de encomenda — MLPB Japão</h1>
      <p className="text-sm text-slate-500">Versão 1 · última atualização: dezembro de 2026</p>
      <p>Ao usar o MLPB Japão você concorda com estes termos, além dos <Link href="/termos" className="text-brand hover:underline">Termos de Uso</Link> da MLPB Cards.</p>

      <h2 className="text-lg font-bold">1. Como funciona</h2>
      <p>Você descreve o produto que procura. A MLPB Cards envia uma cotação com o valor do item. Se você aceitar e pagar, o item é comprado no Japão e fica guardado no fornecedor. Toda semana abre uma lista de envio: você escolhe quais itens quer receber, se eles vêm numa caixa compartilhada com outros clientes ou numa caixa só sua, e como quer receber (Correios, entrega por moto na região atendida ou retirada em mãos). A caixa vem do Japão para a MLPB Cards, que entrega a cada cliente.</p>

      <h2 className="text-lg font-bold">2. Valores</h2>
      <p>[Texto provisório] O valor da cotação cobre só o item. Quando a caixa chega na MLPB Cards, você recebe uma cobrança única com: a sua parte do frete internacional (dividido pelo peso dos itens de cada cliente), a sua parte do imposto de importação pago pela MLPB Cards aos Correios (dividido pelo valor dos itens de cada cliente) e o frete nacional ou a entrega. Na caixa só sua, você paga o frete internacional e o imposto da caixa inteira. Na caixa compartilhada, o valor total da caixa pode cair numa faixa de imposto mais alta. Os itens só são enviados ou entregues depois do pagamento dessa cobrança.</p>

      <h2 className="text-lg font-bold">3. Pagamento</h2>
      <p>[Texto provisório] Os pagamentos são feitos por Pix, na chave informada na área do cliente, e registrados manualmente pela MLPB Cards.</p>

      <h2 className="text-lg font-bold">4. Prazos, condição e riscos</h2>
      <p>[Texto provisório] Prazos de compra, armazenagem, envio e alfândega podem variar. A condição informada (NM, SP, MP, HP ou Lacrado) segue a descrição do vendedor japonês. Regras sobre itens esgotados, cancelamentos, extravio e taxação serão detalhadas aqui.</p>

      <h2 className="text-lg font-bold">5. Contato</h2>
      <p>Dúvidas: fale com a MLPB Cards pelo WhatsApp da loja.</p>
    </article>
  );
}
