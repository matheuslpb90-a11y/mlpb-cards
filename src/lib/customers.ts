import "server-only";
import { db } from "./db";
import { normalizePhone, phoneKey, phoneVariants } from "./phone";

export type CustomerData = {
  whatsapp?: string;
  name: string; cpf: string; cep: string; street: string; number: string; complement: string;
  neighborhood: string; city: string; state: string; notes: string;
};

export async function getCustomer(phone: string) {
  return db.customer.findUnique({ where: { phone: phoneKey(phone) } });
}

/** Cadastros de vários telefones de uma vez (mapa chave do telefone → cadastro). */
export async function customersByPhone(phones: string[]) {
  const keys = [...new Set(phones.map(phoneKey))];
  const rows = keys.length ? await db.customer.findMany({ where: { phone: { in: keys } } }) : [];
  return new Map(rows.map((r) => [r.phone, r]));
}

/**
 * Salva o cadastro e coloca o nome nos invoices e caixas desse telefone.
 * Se o WhatsApp foi corrigido (ex.: faltava o 9), passa a usar o número novo nas mensagens
 * e, se for outro número, move os invoices e caixas para ele.
 */
export async function saveCustomer(phone: string, data: CustomerData) {
  const { whatsapp, ...rest } = data;
  const clean = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, String(v ?? "").trim()])) as Omit<CustomerData, "whatsapp">;
  clean.cpf = clean.cpf.replace(/\D/g, "");
  clean.cep = clean.cep.replace(/\D/g, "");
  clean.state = clean.state.toUpperCase().slice(0, 2);

  const wa = normalizePhone(whatsapp || phone);
  const oldKey = phoneKey(phone);
  const key = phoneKey(wa);
  const oldPhones = phoneVariants(phone);
  if (key !== oldKey) {
    // número diferente: os invoices e caixas desse cliente passam para o número certo
    await db.invoice.updateMany({ where: { phone: { in: oldPhones } }, data: { phone: wa } });
    await db.box.updateMany({ where: { phone: { in: oldPhones } }, data: { phone: wa } });
    await db.customer.deleteMany({ where: { phone: oldKey } });
  }
  const c = await db.customer.upsert({ where: { phone: key }, create: { phone: key, waPhone: wa, ...clean }, update: { waPhone: wa, ...clean } });
  if (clean.name) {
    const phones = phoneVariants(wa);
    await db.invoice.updateMany({ where: { phone: { in: phones } }, data: { name: clean.name } });
    await db.box.updateMany({ where: { phone: { in: phones } }, data: { name: clean.name } });
  }
  return c;
}

/** Endereço no formato usado na caixa (envio). */
export function customerAddress(c: { name: string; cpf?: string; cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string } | null) {
  if (!c || !c.cep) return null;
  return { name: c.name, cpf: c.cpf ?? "", cep: c.cep, street: c.street, number: c.number, complement: c.complement, neighborhood: c.neighborhood, city: c.city, state: c.state };
}
