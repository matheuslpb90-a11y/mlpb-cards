"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { emailConfigured, getOwnerNotify, saveOwnerNotify, sendOwnerEmail, type OwnerNotify } from "@/lib/owner-notify";
import { WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { sendText } from "@/lib/zapi";

export async function saveOwnerNotifyAction(c: OwnerNotify) {
  await requireAdmin();
  const phone = c.phone.replace(/\D/g, "");
  if (phone && (phone.length < 10 || phone.length > 13)) return { error: "WhatsApp inválido (use DDD + número)." };
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) return { error: "E-mail inválido." };
  await saveOwnerNotify({ whats: c.whats, mail: c.mail, phone: phone && !phone.startsWith("55") ? `55${phone}` : phone, email: c.email.trim() });
  revalidatePath("/admin/pedidos");
  return { ok: "✔ Salvo" };
}

export async function testOwnerNotifyAction() {
  await requireAdmin();
  const c = await getOwnerNotify();
  const msg = "🛒 *Teste de aviso de compra* — quando alguém pagar um pedido no site, o aviso chega assim, com o nome do cliente, as cartas, o envio e o total. ✅";
  const res: string[] = [];
  if (c.whats) {
    try {
      const { privateChat } = await import("@/lib/auctions");
      const to = await privateChat((c.phone || WHATSAPP_NUMBER).replace(/\D/g, ""));
      await sendText(to, msg);
      const { lastChatTrace } = await import("@/lib/auctions");
      res.push(`WhatsApp enviado para +${to} ✅ (conferência do WhatsApp: ${lastChatTrace.whatsapp ?? "-"})`);
    } catch (e) { res.push(`WhatsApp falhou: ${String(e).slice(0, 120)}`); }
  }
  if (c.mail) {
    if (!c.email) res.push("E-mail: informe o endereço");
    else if (!emailConfigured()) res.push("E-mail: falta configurar o RESEND_API_KEY na Vercel");
    else try { await sendOwnerEmail(c.email, `🛒 Teste de aviso de compra — MLPB Cards (${new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })})`, msg.replace(/\*/g, "")); res.push("E-mail enviado ✅"); } catch (e) { res.push(`E-mail falhou: ${String(e).slice(0, 160)}`); }
  }
  return { ok: res.join(" · ") || "Ligue o WhatsApp ou o e-mail primeiro." };
}
