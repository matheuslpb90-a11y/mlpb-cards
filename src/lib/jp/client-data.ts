import "server-only";
import { Prisma } from "@prisma/client";
import { asCustomer } from "./db";

// Consultas do CLIENTE: só as views públicas (preço final, referências, economia).
// Nunca use tx.jpItem / tx.jpRequest aqui — o papel do cliente nem tem acesso a essas tabelas.

export type ClientRequest = {
  id: string;
  description: string;
  link: string;
  photosJson: string;
  note: string;
  status: string;
  title: string;
  condition: string;
  quantity: number;
  photo: string;
  quoteNote: string;
  priceCents: number;
  savingsCents: number;
  savingsPct: number;
  paid: boolean;
  quotedAt: Date | null;
  createdAt: Date;
};

export type ClientItem = {
  id: string;
  name: string;
  photo: string;
  condition: string;
  quantity: number;
  priceCents: number;
  savingsCents: number;
  savingsPct: number;
  paidAt: Date | null;
  status: string;
  packageId: string | null;
  tracking: string;
  createdAt: Date;
};

export type ClientPackage = {
  id: string;
  code: string;
  tracking: string;
  status: string;
  sentAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
  isGroup: boolean;
  groupId: string | null;
  isReceiver: boolean;
  receiverName: string;
  recipientCpf: string;
  cpfConfirmedAt: Date | null;
};
export type ClientList = { id: string; closesAt: Date; joined: boolean; groupId: string | null; groupCode: string | null; isReceiver: boolean; receiverName: string };
export type ClientListItem = { listId: string; itemId: string; selected: boolean };
export type ClientGroupMember = { groupId: string; listId: string; isMe: boolean; isReceiver: boolean; firstName: string; itemCount: number };
export type ClientCharge = { id: string; packageId: string; weightG: number; amountCents: number; paidAt: Date | null };

export function clientRequests(userId: string) {
  return asCustomer(userId, (tx) => tx.$queryRaw<ClientRequest[]>`
    SELECT "id", "description", "link", "photosJson", "note", "status", "title", "condition", "quantity", "photo", "quoteNote",
           "priceCents", "savingsCents", "savingsPct", "paid", "quotedAt", "createdAt"
    FROM jp_client_request WHERE "userId" = ${userId} ORDER BY "createdAt" DESC LIMIT 200`);
}

export function clientItems(userId: string, period: { from?: Date | null; to?: Date | null } = {}) {
  const conds = [Prisma.sql`"userId" = ${userId}`];
  if (period.from) conds.push(Prisma.sql`"createdAt" >= ${period.from}`);
  if (period.to) conds.push(Prisma.sql`"createdAt" <= ${period.to}`);
  return asCustomer(userId, (tx) => tx.$queryRaw<ClientItem[]>`
    SELECT "id", "name", "photo", "condition", "quantity", "priceCents", "savingsCents", "savingsPct",
           "paidAt", "status", "packageId", "tracking", "createdAt"
    FROM jp_client_item WHERE ${Prisma.join(conds, " AND ")} ORDER BY "createdAt" DESC`);
}

export function clientPackages(userId: string) {
  return asCustomer(userId, (tx) => tx.$queryRaw<ClientPackage[]>`
    SELECT "id", "code", "tracking", "status", "sentAt", "deliveredAt", "createdAt", "isGroup", "groupId", "isReceiver",
           "receiverName", "recipientCpf", "cpfConfirmedAt"
    FROM jp_client_package ORDER BY "createdAt" DESC`);
}

/** Tudo do envio de uma vez (lista aberta, itens congelados, grupo, cobranças de frete, pacotes). */
export function clientShipping(userId: string) {
  return asCustomer(userId, async (tx) => ({
    lists: await tx.$queryRaw<ClientList[]>`
      SELECT "id", "closesAt", "joined", "groupId", "groupCode", "isReceiver", "receiverName" FROM jp_client_list WHERE "closesAt" > now() ORDER BY "closesAt"`,
    listItems: await tx.$queryRaw<ClientListItem[]>`SELECT "listId", "itemId", "selected" FROM jp_client_list_item`,
    members: await tx.$queryRaw<ClientGroupMember[]>`
      SELECT "groupId", "listId", "isMe", "isReceiver", "firstName", "itemCount" FROM jp_client_group_member ORDER BY "isReceiver" DESC, "firstName"`,
    charges: await tx.$queryRaw<ClientCharge[]>`SELECT "id", "packageId", "weightG", "amountCents", "paidAt" FROM jp_client_charge`,
    packages: await tx.$queryRaw<ClientPackage[]>`
      SELECT "id", "code", "tracking", "status", "sentAt", "deliveredAt", "createdAt", "isGroup", "groupId", "isReceiver",
             "receiverName", "recipientCpf", "cpfConfirmedAt"
      FROM jp_client_package ORDER BY "createdAt" DESC`,
  }));
}

/** Alertas do topo: CPF pendente no Minhas Importações e lista de envio aberta. */
export function clientAlerts(userId: string) {
  return asCustomer(userId, async (tx) => ({
    cpf: await tx.$queryRaw<{ id: string; code: string; tracking: string; recipientCpf: string }[]>`
      SELECT "id", "code", "tracking", "recipientCpf" FROM jp_client_package
      WHERE "isReceiver" AND "tracking" <> '' AND "cpfConfirmedAt" IS NULL AND "status" IN ('ENVIADO', 'NO_BRASIL')`,
    list: await tx.$queryRaw<{ id: string; closesAt: Date; joined: boolean }[]>`
      SELECT "id", "closesAt", "joined" FROM jp_client_list WHERE "closesAt" > now() ORDER BY "closesAt" LIMIT 1`,
  }));
}

export async function clientJoinList(userId: string, d: { listId: string; itemIds: string[]; mode: "solo" | "criar" | "entrar"; code: string; terms: boolean }) {
  const [r] = await asCustomer(userId, (tx) => tx.$queryRaw<{ r: string }[]>`
    SELECT jp_client_join_list(${d.listId}, ${d.itemIds}::text[], ${d.mode}, ${d.code}, ${d.terms}) AS r`);
  return r?.r ?? "";
}

export async function clientConfirmCpf(userId: string, packageId: string) {
  const [r] = await asCustomer(userId, (tx) => tx.$queryRaw<{ r: boolean }[]>`SELECT jp_client_confirm_cpf(${packageId}) AS r`);
  return !!r?.r;
}

export async function clientCreateRequest(userId: string, d: { description: string; link: string; photos: string[]; note: string }) {
  await asCustomer(userId, (tx) => tx.$queryRaw`SELECT jp_client_create_request(${d.description}, ${d.link}, ${JSON.stringify(d.photos)}, ${d.note})`);
}

export async function clientAnswerQuote(userId: string, id: string, accept: boolean) {
  const [r] = await asCustomer(userId, (tx) => tx.$queryRaw<{ r: string }[]>`SELECT jp_client_answer_quote(${id}, ${accept}) AS r`);
  return r?.r ?? "";
}

export function clientProfile(userId: string) {
  return asCustomer(userId, (tx) => tx.jpProfile.findUnique({ where: { userId } }));
}

export function clientAcceptTerms(userId: string) {
  const now = new Date();
  return asCustomer(userId, (tx) =>
    tx.jpProfile.upsert({ where: { userId }, create: { userId, termsAt: now, privacyAt: now }, update: { termsAt: now, privacyAt: now } }),
  );
}
