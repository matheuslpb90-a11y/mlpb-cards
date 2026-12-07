"use server";

import { db } from "@/lib/db";
import { quoteShipping, type ShippingOption } from "@/lib/shipping";
import { boxBalance, boxItemCount, freeShippingCents } from "@/lib/boxes";
import { createCheckoutLink, infinitePayEnabled } from "@/lib/infinitepay";
import { siteUrl } from "@/lib/orders";
import { onlyDigits } from "@/lib/money";

export type Address = { name: string; cpf?: string; cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string };

async function load(code: number, token: string) {
  const box = await db.box.findUnique({ where: { code }, include: { orders: true, invoices: true } });
  if (!box || box.token !== token) throw new Error("Caixa não encontrada.");
  return box;
}

export async function quoteBoxAction(code: number, token: string, cep: string): Promise<{ options?: ShippingOption[]; error?: string }> {
  try {
    const box = await load(code, token);
    if (onlyDigits(cep).length !== 8) return { error: "Informe um CEP válido." };
    const options = await quoteShipping(cep, await boxItemCount(box.id), boxBalance(box), { accumulate: false });
    return { options };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Não foi possível calcular o frete." };
  }
}

export async function requestBoxShippingAction(
  code: number,
  token: string,
  choice: { kind: "envio"; optionId: string; address: Address; useFrete?: boolean } | { kind: "retirada" },
): Promise<{ url?: string; done?: boolean; error?: string }> {
  try {
    const box = await load(code, token);
    if (box.status !== "PENDENTE") return { error: "O envio desta caixa já foi solicitado." };
    if (choice.kind === "retirada") {
      await db.box.update({ where: { id: box.id }, data: { status: "FRETE_SOLICITADO", shippingMethod: "RETIRADA", requestedAt: new Date() } });
      return { done: true };
    }
    const a = choice.address;
    if (!a.name.trim() || onlyDigits(a.cep).length !== 8 || !a.street.trim() || !a.number.trim() || !a.city.trim() || a.state.trim().length !== 2)
      return { error: "Preencha o endereço completo." };
    a.cpf = onlyDigits(a.cpf ?? "");
    if (a.cpf.length !== 11) return { error: "Informe o CPF de quem recebe (11 números) — é exigido pelos Correios." };
    // guarda CPF e endereço no cadastro do cliente (conta do site ou cadastro do leilão), para as próximas vezes
    await saveShippingProfile(box.phone, box.userId, a).catch(() => {});
    const balance = boxBalance(box);
    const options = await quoteShipping(a.cep, await boxItemCount(box.id), balance, { accumulate: false });
    const opt = options.find((o) => o.id === choice.optionId);
    if (!opt) return { error: "Forma de envio indisponível. Calcule de novo." };
    let free = opt.priceCents === 0 || balance >= (await freeShippingCents());
    // frete grátis da carteira MLPB (prêmio): usa 1 e não cobra o frete
    if (!free && choice.useFrete) {
      const { spendFreeShipping } = await import("@/lib/wallet");
      free = await db.$transaction((tx) => spendFreeShipping(tx, box.phone, `Frete grátis da caixa #${box.code}`, `BOX-${box.code}-FRETE`));
    }
    await db.box.update({
      where: { id: box.id },
      data: {
        addressJson: JSON.stringify(a),
        name: box.name || a.name,
        shippingMethod: free ? "GRATIS" : opt.label,
        shippingCents: free ? 0 : opt.priceCents,
        ...(free ? { status: "FRETE_SOLICITADO", shippingPaid: true, requestedAt: new Date() } : {}),
      },
    });
    if (free) {
      // envio grátis: não há pagamento — gera a etiqueta na hora
      const { autoLabel } = await import("@/lib/labels");
      await autoLabel({ kind: "box", id: box.id });
      return { done: true };
    }
    if (!infinitePayEnabled()) return { error: "Pagamento online indisponível. Fale com a loja pelo WhatsApp." };
    const url = await createCheckoutLink({
      orderNsu: `B${box.code}`,
      items: [{ description: `Frete ${opt.label} — caixa #${box.code}`, quantity: 1, priceCents: opt.priceCents }],
      customer: { name: a.name, phone: box.phone },
      address: { cep: a.cep, number: a.number, complement: a.complement },
      redirectUrl: `${siteUrl()}/pagamento/retorno`,
      webhookUrl: `${siteUrl()}/api/webhooks/infinitepay`,
    });
    return { url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Não foi possível solicitar o envio." };
  }
}

/** Salva CPF e endereço informados no envio: na conta do site (se faltar) e no cadastro do cliente do leilão. */
async function saveShippingProfile(phone: string, userId: string | null, a: Address) {
  const addr = { cpf: a.cpf ?? "", cep: onlyDigits(a.cep), street: a.street.trim(), number: a.number.trim(), complement: a.complement.trim(), neighborhood: a.neighborhood.trim(), city: a.city.trim(), state: a.state.trim().toUpperCase() };
  if (userId) {
    const u = await db.user.findUnique({ where: { id: userId } });
    if (u && (!u.cpf || !u.cep)) await db.user.update({ where: { id: userId }, data: addr });
  }
  const { getCustomer, saveCustomer } = await import("@/lib/customers");
  const c = await getCustomer(phone);
  await saveCustomer(phone, { whatsapp: c?.waPhone || undefined, name: c?.name || a.name, notes: c?.notes ?? "", ...addr });
}
