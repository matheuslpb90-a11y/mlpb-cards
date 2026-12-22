import "server-only";
import { db } from "../db";
import { whatsappLinkTo } from "../whatsapp";
import { JP_ITEM_LABEL } from "./format";

/** Nome/contato dos clientes (tabela de usuários do site). */
export async function usersById(ids: string[]) {
  const users = await db.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true, email: true, phone: true, cpf: true, cep: true, street: true, number: true, complement: true, neighborhood: true, city: true, state: true } });
  return new Map(users.map((u) => [u.id, u]));
}

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.mlpbcards.com.br";

/** Mensagem pronta de atualização para o cliente (sem custo nem referências). */
export function jpWhatsLink(user: { name: string; phone: string }, items: { name: string; status: string; paidAt: Date | null }[], extra = "") {
  const first = user.name.split(" ")[0];
  const lines = items.slice(0, 15).map((i) => `• ${i.name} — ${JP_ITEM_LABEL[i.status] ?? i.status}${i.paidAt ? "" : " (pagamento pendente)"}`);
  const text = [`Olá, ${first}! Atualização dos seus pedidos MLPB Japão 🇯🇵`, "", ...lines, ...(items.length > 15 ? [`… e mais ${items.length - 15} item(ns)`] : []), ...(extra ? ["", extra] : []), "", `Acompanhe tudo em ${SITE}/japao/pedidos`].join("\n");
  return whatsappLinkTo(user.phone, text);
}
