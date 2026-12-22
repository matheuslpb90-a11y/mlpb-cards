import type { Metadata } from "next";
import Link from "next/link";
import { getJpPublicConfig } from "@/lib/jp/db";
import { WHATSAPP_NUMBER } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Termos do serviço de encomenda — MLPB Japão" };
export const dynamic = "force-dynamic";

const H = ({ children }: { children: React.ReactNode }) => <h2 className="pt-2 text-lg font-bold">{children}</h2>;

export default async function JpTermos() {
  const cfg = await getJpPublicConfig();
  const phone = WHATSAPP_NUMBER.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
  const seller = cfg.sellerName || "MLPB Cards";

  return (
    <article className="mx-auto max-w-3xl space-y-3 leading-relaxed">
      <h1 className="text-2xl font-bold">Termos do serviço de encomenda — MLPB Japão</h1>
      <p className="text-sm text-slate-500">Versão 3 · vigente desde 22 de dezembro de 2026. Você pode salvar ou imprimir esta página a qualquer momento.</p>

      <div className="rounded-lg border border-slate-300 p-3 text-sm">
        <p className="font-semibold">Resumo do que você precisa saber antes de contratar</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>Pagamento por Pix sem taxa, ou por cartão de crédito com a taxa do cartão mostrada antes de pagar.</li>
          <li>O valor da cotação é o preço do item. O frete internacional, o imposto de importação e o frete nacional são cobrados depois, numa cobrança única, quando a caixa chega na MLPB, pelo valor efetivamente pago, sem acréscimo.</li>
          <li>Na caixa compartilhada, o frete é dividido pelo peso e o imposto pelo valor dos itens de cada cliente.</li>
          <li>Você pode cancelar sem custo antes da compra no Japão e pode desistir em até 7 dias depois de receber o item, com devolução integral do que pagou.</li>
          <li>Se o item chegar diferente da condição anunciada, se extraviar ou for danificado no transporte, você recebe outro equivalente ou o seu dinheiro de volta.</li>
        </ul>
      </div>

      <H>1. Quem presta o serviço</H>
      <p>
        O MLPB Japão é um serviço da <strong>{seller}</strong>
        {cfg.sellerDoc && <>, inscrita sob o nº <strong>{cfg.sellerDoc}</strong></>}
        {cfg.sellerAddress && <>, com endereço em {cfg.sellerAddress}</>}.
        Atendimento pelo WhatsApp <a className="text-brand hover:underline" href={`https://wa.me/${WHATSAPP_NUMBER}`}>{phone}</a>
        {cfg.sellerEmail && <> e pelo e-mail <a className="text-brand hover:underline" href={`mailto:${cfg.sellerEmail}`}>{cfg.sellerEmail}</a></>}.
        Estes termos complementam os <Link href="/termos" className="text-brand hover:underline">Termos de Uso</Link> e a <Link href="/privacidade" className="text-brand hover:underline">Política de Privacidade</Link> da MLPB Cards. Se houver conflito, valem estes termos para o serviço de encomenda.
      </p>

      <H>2. Como funciona</H>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Você descreve o produto que procura (carta, slab, selado ou outro item colecionável).</li>
        <li>A MLPB Cards envia uma cotação com foto ou descrição, condição e preço do item.</li>
        <li>Se você aceitar, paga o item por Pix. Depois da confirmação do pagamento, a MLPB Cards compra o item no Japão e ele fica guardado no fornecedor.</li>
        <li>Toda semana abre uma lista de envio. Você escolhe quais itens quer receber, o tipo de caixa (compartilhada ou só sua) e como quer receber (Correios, entrega por moto na região atendida ou retirada em mãos).</li>
        <li>A caixa vem do Japão para a MLPB Cards. Quando ela chega, você recebe a cobrança do envio (item 4). Depois do pagamento, a MLPB Cards entrega os seus itens.</li>
      </ol>
      <p>Você acompanha cada etapa na área do cliente, com a data e o código de rastreio de cada envio.</p>

      <H>3. Preço do item e pagamento</H>
      <p>O preço da cotação já inclui a compra no Japão, as taxas do fornecedor e o serviço da MLPB Cards. O preço só fica garantido depois do aceite e do pagamento, porque o item pode ser vendido a outra pessoa no Japão. Você pode pagar por Pix, na chave informada na área do cliente, sem taxa, ou por cartão de crédito, pela InfinitePay. No cartão é cobrada uma taxa, mostrada em separado com o valor total antes de você confirmar o pagamento (a diferença de preço por meio de pagamento é autorizada pela <a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2017/lei/l13455.htm">Lei 13.455/2017</a>). O mesmo vale para a cobrança do envio (item 4).</p>

      <H>4. Frete internacional, imposto e entrega</H>
      <p>Esses valores dependem do peso da caixa, do valor declarado e da tributação aplicada na chegada ao Brasil, por isso só são conhecidos quando a caixa chega. Eles são cobrados numa cobrança única, que mostra cada parte em separado:</p>
      <ul className="list-disc space-y-1 pl-5">
        <li><strong>Frete internacional:</strong> o valor pago pela caixa, dividido entre os clientes pelo peso dos itens de cada um.</li>
        <li><strong>Imposto de importação e demais tributos:</strong> o valor pago aos Correios ou à Receita Federal, conforme a legislação vigente, dividido entre os clientes pelo valor dos itens de cada um.</li>
        <li><strong>Frete nacional ou entrega:</strong> o custo de envio pelos Correios ou da entrega por moto até o seu endereço. A retirada em mãos não tem custo.</li>
      </ul>
      <p>Na <strong>caixa só sua</strong>, você paga o frete internacional e os tributos da caixa inteira. Na <strong>caixa compartilhada</strong>, o custo costuma ser menor, mas o valor total da caixa pode cair numa faixa de tributação mais alta. A MLPB Cards repassa esses valores pelo que efetivamente pagou, sem acréscimo, e envia os comprovantes se você pedir. Os itens são enviados ou entregues depois do pagamento dessa cobrança.</p>

      <H>5. Prazos</H>
      <p>Os prazos abaixo são estimativas e dependem do fornecedor japonês, da transportadora internacional e da fiscalização aduaneira, que não estão sob controle da MLPB Cards:</p>
      <ul className="list-disc space-y-1 pl-5">
        <li>Compra no Japão: até 3 dias úteis depois da confirmação do pagamento do item.</li>
        <li>Lista de envio: semanal; a data de fechamento aparece na área do cliente.</li>
        <li>Transporte internacional e liberação na alfândega: normalmente de 2 a 6 semanas.</li>
        <li>Entrega no Brasil: prazo dos Correios para o seu CEP, ou combinado com você para moto e retirada.</li>
      </ul>
      <p>Se algum prazo for passar muito do previsto, a MLPB Cards avisa você.</p>

      <H>6. Cancelamento antes da compra e item indisponível</H>
      <p>Você pode cancelar o pedido sem nenhum custo enquanto o item não tiver sido comprado no Japão. Se o item ficar indisponível antes da compra, você escolhe entre receber de volta tudo o que pagou, em até 5 dias úteis, ou aceitar outro item equivalente que lhe for oferecido (<a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/leis/l8078.htm">CDC, art. 35</a>).</p>

      <H>7. Direito de arrependimento</H>
      <p>Como a contratação é feita pela internet, você pode desistir da compra em até <strong>7 dias</strong> contados do recebimento do item, sem precisar dar motivo (<a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/leis/l8078.htm">CDC, art. 49</a>). Para isso, avise pelo WhatsApp ou pelo e-mail de atendimento; a MLPB Cards confirma o recebimento do pedido de imediato. Todos os valores pagos, inclusive frete, tributos e taxa do cartão, são devolvidos, corrigidos (por Pix ou por estorno no cartão, conforme o meio usado), e o custo de devolução do item é da MLPB Cards. O item deve ser devolvido como foi recebido.</p>

      <H>8. Condição do item, defeitos e divergências</H>
      <p>A condição informada na cotação (NM, SP, MP, HP ou Lacrado) segue a descrição e as fotos do vendedor japonês e é conferida pela MLPB Cards quando a caixa chega. Se o item chegar com defeito ou diferente do anunciado, avise em até <strong>90 dias</strong> depois do recebimento; para defeito que só aparece com o tempo, o prazo conta de quando ele for percebido (<a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/leis/l8078.htm">CDC, art. 26</a>). Se o problema não for resolvido em até 30 dias, você escolhe entre a troca por outro item equivalente, a devolução do valor pago, corrigido, ou um desconto proporcional (<a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/leis/l8078.htm">CDC, art. 18</a>).</p>

      <H>9. Extravio, avaria e retenção na alfândega</H>
      <p>Até a entrega a você, o risco do transporte é da MLPB Cards. Se o item for extraviado, danificado no transporte ou retido pela fiscalização sem culpa sua, você escolhe entre receber outro item equivalente ou a devolução de tudo o que pagou por ele. Mantenha o seu endereço e telefone atualizados na aba Dados: se uma entrega voltar por endereço errado ou ausência repetida, um novo envio pode ser cobrado pelo custo real.</p>

      <H>10. Entrega por moto e retirada</H>
      <p>A entrega por moto só é oferecida na região informada na lista de envio. A retirada em mãos é combinada pelo WhatsApp, em local e horário acertados com você. Você pode mudar a forma de entrega antes da cobrança do envio.</p>

      <H>11. Seus dados pessoais</H>
      <p>Para prestar o serviço, a MLPB Cards trata o seu nome, e-mail, telefone, CPF e endereço, para comprar, cobrar, entregar e cumprir obrigações legais e fiscais. Os seus dados são compartilhados apenas com quem faz a entrega (Correios ou entregador) e, quando exigido, com autoridades. Eles não são enviados aos vendedores no Japão, e os outros clientes da caixa compartilhada não veem os seus dados nem os seus valores. Você pode pedir a qualquer momento acesso, correção ou eliminação dos seus dados e as demais medidas previstas na <a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm">Lei Geral de Proteção de Dados (art. 18)</a>. Mais detalhes na <Link href="/privacidade" className="text-brand hover:underline">Política de Privacidade</Link>.</p>

      <H>12. Atendimento</H>
      <p>Dúvidas, reclamações, cancelamentos e pedidos de arrependimento podem ser feitos pelo WhatsApp ou pelo e-mail de atendimento. A MLPB Cards confirma o recebimento e responde em até 5 dias (<a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm">Decreto 7.962/2013, art. 4º</a>).</p>

      <H>13. Mudanças nestes termos</H>
      <p>Estes termos podem ser atualizados. A nova versão é publicada nesta página com a data, e as mudanças não se aplicam a pedidos já aceitos.</p>

      <H>14. Foro</H>
      <p>Você pode resolver qualquer disputa sobre este serviço no foro do seu domicílio (<a className="text-brand hover:underline" href="https://www.planalto.gov.br/ccivil_03/leis/l8078.htm">CDC, art. 101</a>), sem prejuízo dos órgãos de defesa do consumidor, como o Procon e o consumidor.gov.br.</p>
    </article>
  );
}
