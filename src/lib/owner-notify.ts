import "server-only";
import { db } from "./db";
import { formatBRL } from "./money";
import { siteUrl } from "./orders";
import { WHATSAPP_NUMBER } from "./whatsapp";
import { log, sendText } from "./zapi";

// Avisos para o DONO da loja quando alguém compra pelo site: no WhatsApp (pelo bot) e/ou por e-mail (Resend).
export type OwnerNotify = { whats: boolean; phone: string; mail: boolean; email: string };
const DEFAULT: OwnerNotify = { whats: true, phone: "", mail: true, email: "" };

export async function getOwnerNotify(): Promise<OwnerNotify> {
  const s = await db.setting.findUnique({ where: { key: "ownerNotify" } });
  let c: Partial<OwnerNotify> = {};
  try { c = JSON.parse(s?.value || "{}"); } catch {}
  return { ...DEFAULT, ...c };
}

export async function saveOwnerNotify(c: OwnerNotify) {
  const value = JSON.stringify(c);
  await db.setting.upsert({ where: { key: "ownerNotify" }, create: { key: "ownerNotify", value }, update: { value } });
}

export const emailConfigured = () => !!process.env.RESEND_API_KEY;

/** E-mail pelo Resend (https://resend.com). Sem domínio próprio verificado, o Resend só entrega no e-mail da própria conta — perfeito para avisos ao dono. */
export async function sendOwnerEmail(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY não configurada");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM || "MLPB Cards <onboarding@resend.dev>", to: [to], subject, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/** "Fulano realizou uma compra no seu site" — chamado quando o pagamento do pedido é confirmado. */
export async function notifyOwnerOrderPaid(orderId: string) {
  const c = await getOwnerNotify();
  if (!c.whats && !c.mail) return;
  const o = await db.order.findUnique({ where: { id: orderId }, include: { user: true, items: true } });
  if (!o) return;
  const envio = o.shippingMethod === "ACUMULAR" ? "Guardar na loja (acumular)" : `${o.shippingMethod} — ${formatBRL(o.shippingCents)}`;
  const lines = [
    `🛒 *${o.user.name}* realizou uma compra no seu site!`,
    "",
    `Pedido *#${o.code}* · pago ✅`,
    ...o.items.map((i) => `• ${i.quantity}× ${i.name} — ${formatBRL(i.priceCents * i.quantity)}`),
    "",
    `Envio: ${envio}`,
    `*Total: ${formatBRL(o.totalCents)}*`,
    "",
    `📱 Cliente: +${o.user.phone}`,
    `🔗 ${siteUrl()}/admin/pedidos`,
  ];
  if (c.whats) {
    const { privateChat } = await import("./auctions");
    const to = await privateChat((c.phone || WHATSAPP_NUMBER).replace(/\D/g, "")); // acerta o 9 extra conforme o DDD
    await sendText(to, lines.join("\n")).catch((e) => log("erro-aviso-dono", { canal: "whatsapp", pedido: o.code, error: String(e) }));
  }
  if (c.mail && c.email && emailConfigured()) {
    await sendOwnerEmail(c.email, `🛒 Nova compra no site — Pedido #${o.code} (${formatBRL(o.totalCents)})`, lines.join("\n").replace(/\*/g, "")).catch((e) =>
      log("erro-aviso-dono", { canal: "email", pedido: o.code, error: String(e) }),
    );
  }
}
