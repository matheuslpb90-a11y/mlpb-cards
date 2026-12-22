import "server-only";
import { db } from "../db";
import { createCheckoutLink, infinitePayEnabled } from "../infinitepay";
import { siteUrl } from "../orders";
import { asSystem, getJpPublicConfig } from "./db";
import { clientItems, clientShipping } from "./client-data";
import { jpCardTotal } from "./pricing";

// Cartão de crédito no MLPB Japão (InfinitePay). A taxa é paga pelo comprador e aparece separada
// antes do pagamento (Lei 13.455/2017 autoriza preço diferente por meio de pagamento).
// O pagamento só é marcado depois de conferido na InfinitePay (webhook ou página de retorno).

export async function jpCardAvailable() {
  const cfg = await getJpPublicConfig();
  return { on: cfg.cardOn && infinitePayEnabled(), feePct: cfg.cardFeePct };
}

/** O que o cliente pagaria agora no cartão (para mostrar antes do clique). */
export async function jpCardQuote(userId: string, kind: "ITENS" | "ENVIO", chargeId?: string) {
  const { on, feePct } = await jpCardAvailable();
  if (!on) return null;
  if (kind === "ITENS") {
    const items = (await clientItems(userId)).filter((i) => !i.paidAt && i.priceCents > 0);
    if (!items.length) return null;
    const base = items.reduce((s, i) => s + i.priceCents, 0);
    return { ...jpCardTotal(base, feePct), feePct, refs: items.map((i) => i.id), label: `${items.length} item(ns) MLPB Japão` };
  }
  const { charges } = await clientShipping(userId);
  const c = charges.find((x) => x.id === chargeId && !x.paidAt && x.amountCents > 0);
  if (!c) return null;
  return { ...jpCardTotal(c.amountCents, feePct), feePct, refs: [c.id], label: "Envio MLPB Japão" };
}

/** Cria o link de pagamento da InfinitePay com o valor + taxa. */
export async function startJpCardPayment(userId: string, kind: "ITENS" | "ENVIO", chargeId?: string) {
  const q = await jpCardQuote(userId, kind, chargeId);
  if (!q) throw new Error("Não há nada para pagar no cartão agora.");
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true, phone: true } });
  const pay = await db.jpCardPayment.create({
    data: { userId, kind, refsJson: JSON.stringify(q.refs), baseCents: q.baseCents, feeCents: q.feeCents, totalCents: q.totalCents },
  });
  const items = [{ description: q.label, quantity: 1, priceCents: q.baseCents }];
  if (q.feeCents > 0) items.push({ description: `Taxa do cartão (${String(q.feePct).replace(".", ",")}%)`, quantity: 1, priceCents: q.feeCents });
  return createCheckoutLink({
    orderNsu: `J${pay.code}`,
    items,
    customer: user?.phone ? { name: user.name, email: user.email, phone: user.phone } : undefined,
    redirectUrl: `${siteUrl()}/pagamento/retorno`,
    webhookUrl: `${siteUrl()}/api/webhooks/infinitepay`,
  });
}

/** Marca como pago (chamar só depois de checkPayment confirmar). Idempotente. */
export async function markJpCardPaid(code: number, p: { transactionNsu: string; paidAmountCents?: number }) {
  const pay = await db.jpCardPayment.findUnique({ where: { code } });
  if (!pay) return null;
  if (pay.status === "PAGO") return pay;
  if (p.paidAmountCents != null && p.paidAmountCents < pay.totalCents) {
    console.error(`[jp-card] J${code}: pago ${p.paidAmountCents} < esperado ${pay.totalCents}`);
    return pay;
  }
  const refs = JSON.parse(pay.refsJson) as string[];
  const now = new Date();
  await asSystem(async (tx) => {
    if (pay.kind === "ITENS") await tx.jpItem.updateMany({ where: { id: { in: refs }, userId: pay.userId, paidAt: null }, data: { paidAt: now } });
    else await tx.jpShipCharge.updateMany({ where: { id: { in: refs }, userId: pay.userId, paidAt: null }, data: { paidAt: now } });
  });
  return db.jpCardPayment.update({ where: { code }, data: { status: "PAGO", paidAt: now, transactionNsu: p.transactionNsu } });
}

/** Para o admin: itens/cobranças pagos no cartão e a taxa recebida (id → taxa em centavos, rateada). */
export async function jpCardPaidRefs(): Promise<Map<string, number>> {
  const rows = await db.jpCardPayment.findMany({ where: { status: "PAGO" }, select: { refsJson: true, feeCents: true } });
  const m = new Map<string, number>();
  for (const r of rows) {
    const refs = JSON.parse(r.refsJson) as string[];
    refs.forEach((id, k) => m.set(id, Math.floor(r.feeCents / refs.length) + (k === 0 ? r.feeCents % refs.length : 0)));
  }
  return m;
}
