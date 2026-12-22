import Link from "next/link";
import { checkPayment, infinitePayEnabled } from "@/lib/infinitepay";
import { markOrderPaid } from "@/lib/orders";
import { markInvoicePaid } from "@/lib/auctions";
import { markBoxShippingPaid } from "@/lib/boxes";
import { markPayGroupPaid } from "@/lib/paygroups";
import { db } from "@/lib/db";
import { markJpCardPaid } from "@/lib/jp/card";
import { SuccessCheck } from "@/components/SuccessCheck";

export const dynamic = "force-dynamic";

type SP = Promise<{ order_nsu?: string; transaction_nsu?: string; slug?: string; receipt_url?: string }>;

// A InfinitePay redireciona para cá após o pagamento.
export default async function PaymentReturnPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const isInvoice = (sp.order_nsu ?? "").startsWith("F");
  const isBox = (sp.order_nsu ?? "").startsWith("B");
  const isGroup = (sp.order_nsu ?? "").startsWith("G");
  const isJp = (sp.order_nsu ?? "").startsWith("J");
  const code = Number(isInvoice || isBox || isGroup || isJp ? sp.order_nsu!.slice(1) : sp.order_nsu);
  let paid = false;
  // Os links secretos (caixa, invoice, "pagar tudo") só aparecem para quem acabou de pagar de verdade:
  // o pagamento é conferido na InfinitePay. Sem isso, qualquer um digitaria um número e veria dados de outro cliente.
  let verified = false;

  let boxToken: string | undefined;
  if (isBox && code && sp.transaction_nsu && sp.slug) {
    const check = await checkPayment({ orderNsu: sp.order_nsu!, transactionNsu: sp.transaction_nsu, slug: sp.slug });
    if (check.paid) {
      verified = true;
      paid = Boolean((await markBoxShippingPaid(code, { transactionNsu: sp.transaction_nsu, paidAmountCents: check.paidAmountCents }))?.shippingPaid);
      boxToken = (await db.box.findUnique({ where: { code }, select: { token: true } }))?.token;
    }
  }
  let invoiceToken = "";

  if (isInvoice && code && sp.transaction_nsu && sp.slug) {
    const inv = await db.invoice.findUnique({ where: { code }, include: { auction: true } });
    const handle = inv?.auction?.infinitepayHandle || undefined;
    const check = await checkPayment({ handle, orderNsu: sp.order_nsu!, transactionNsu: sp.transaction_nsu, slug: sp.slug });
    if (check.paid) {
      verified = true;
      const r = await markInvoicePaid(code, { transactionNsu: sp.transaction_nsu, receiptUrl: sp.receipt_url, paidAmountCents: check.paidAmountCents });
      paid = r?.status === "PAGO";
      invoiceToken = inv?.token ?? "";
    }
  }

  let groupToken = "";
  if (isGroup && code && sp.transaction_nsu && sp.slug) {
    const check = await checkPayment({ orderNsu: sp.order_nsu!, transactionNsu: sp.transaction_nsu, slug: sp.slug });
    if (check.paid) {
      verified = true;
      const g = await markPayGroupPaid(code, { transactionNsu: sp.transaction_nsu, paidAmountCents: check.paidAmountCents });
      paid = g?.status === "PAGO";
      groupToken = (await db.paymentGroup.findUnique({ where: { code }, select: { token: true } }))?.token ?? "";
    }
  }

  let jpHref = "";
  if (isJp && code && sp.transaction_nsu && sp.slug) {
    const check = await checkPayment({ orderNsu: sp.order_nsu!, transactionNsu: sp.transaction_nsu, slug: sp.slug });
    if (check.paid) {
      const r = await markJpCardPaid(code, { transactionNsu: sp.transaction_nsu, paidAmountCents: check.paidAmountCents });
      paid = r?.status === "PAGO";
      jpHref = r?.kind === "ENVIO" ? "/japao/envios" : "/japao/pedidos";
    }
  }

  if (!isInvoice && !isBox && !isGroup && !isJp && infinitePayEnabled() && code && sp.transaction_nsu && sp.slug) {
    const check = await checkPayment({ orderNsu: String(code), transactionNsu: sp.transaction_nsu, slug: sp.slug });
    if (check.paid) {
      const order = await markOrderPaid(code, { transactionNsu: sp.transaction_nsu, receiptUrl: sp.receipt_url, paidAmountCents: check.paidAmountCents });
      paid = !!order && order.status !== "AGUARDANDO_PAGAMENTO";
    }
  }

  return (
    <div className="card mx-auto max-w-lg space-y-4 p-8 text-center">
      {paid ? (
        <>
          <SuccessCheck />
          <h1 className="text-2xl font-bold">Pagamento confirmado!</h1>
          <p className="text-slate-600">Obrigado pela compra. Você pode acompanhar o pedido na sua conta.</p>
        </>
      ) : (
        <>
          <p className="text-5xl">⏳</p>
          <h1 className="text-2xl font-bold">Estamos confirmando seu pagamento</h1>
          <p className="text-slate-600">Assim que a InfinitePay confirmar, o pedido será atualizado automaticamente.</p>
        </>
      )}
      <div className="flex justify-center gap-2">
        {code > 0 && isBox && verified && boxToken && <Link href={`/caixa/${code}?t=${boxToken}`} className="btn-primary">Ver minha caixa</Link>}
        {isGroup && groupToken && <Link href={`/pagar/${groupToken}`} className="btn-primary">Ver pagamento</Link>}
        {isJp && <Link href={jpHref || "/japao/pedidos"} className="btn-primary">Ver no MLPB Japão</Link>}
        {code > 0 && !isBox && !isGroup && !isJp && (isInvoice ? (verified ? <Link href={`/fatura/${code}${invoiceToken ? `?t=${invoiceToken}` : ""}`} className="btn-primary">Ver invoice #{code}</Link> : null) : <Link href={`/pedido/${code}`} className="btn-primary">Ver pedido #{code}</Link>)}
        <Link href="/" className="btn-outline">Voltar ao catálogo</Link>
      </div>
    </div>
  );
}
