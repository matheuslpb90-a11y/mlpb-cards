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
  status: string;
  shared: boolean;
  tracking: string; // rastreio internacional
  sentAt: Date | null;
  arrivedAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
};
export type ClientList = { id: string; closesAt: Date; joined: boolean; shared: boolean; delivery: string };
export type ClientListItem = { listId: string; itemId: string; selected: boolean };
export type ClientCharge = {
  id: string;
  packageId: string;
  weightG: number;
  freightCents: number;
  taxCents: number;
  nationalCents: number;
  amountCents: number;
  paidAt: Date | null;
  delivery: string;
  deliveryStatus: string;
  tracking: string; // rastreio nacional
  sentAt: Date | null;
  deliveredAt: Date | null;
};

const PKG_COLS = Prisma.sql`"id", "code", "status", "shared", "tracking", "sentAt", "arrivedAt", "deliveredAt", "createdAt"`;
const CHARGE_COLS = Prisma.sql`"id", "packageId", "weightG", "freightCents", "taxCents", "nationalCents", "amountCents", "paidAt",
  "delivery", "deliveryStatus", "tracking", "sentAt", "deliveredAt"`;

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
  return asCustomer(userId, (tx) => tx.$queryRaw<ClientPackage[]>`SELECT ${PKG_COLS} FROM jp_client_package ORDER BY "createdAt" DESC`);
}

/** Tudo do envio de uma vez (lista aberta, itens congelados, cobranças/entregas, caixas). */
export function clientShipping(userId: string) {
  return asCustomer(userId, async (tx) => ({
    lists: await tx.$queryRaw<ClientList[]>`
      SELECT "id", "closesAt", "joined", "shared", "delivery" FROM jp_client_list WHERE "closesAt" > now() ORDER BY "closesAt"`,
    listItems: await tx.$queryRaw<ClientListItem[]>`SELECT "listId", "itemId", "selected" FROM jp_client_list_item`,
    charges: await tx.$queryRaw<ClientCharge[]>`SELECT ${CHARGE_COLS} FROM jp_client_charge ORDER BY "createdAt" DESC`,
    packages: await tx.$queryRaw<ClientPackage[]>`SELECT ${PKG_COLS} FROM jp_client_package ORDER BY "createdAt" DESC`,
  }));
}

/** Avisos do topo: cobrança de envio pendente e lista de envio aberta. */
export function clientAlerts(userId: string) {
  return asCustomer(userId, async (tx) => ({
    charges: await tx.$queryRaw<{ id: string; amountCents: number; code: string }[]>`
      SELECT c."id", c."amountCents", p."code" FROM jp_client_charge c JOIN jp_client_package p ON p."id" = c."packageId"
      WHERE c."paidAt" IS NULL AND c."amountCents" > 0`,
    list: await tx.$queryRaw<{ id: string; closesAt: Date; joined: boolean }[]>`
      SELECT "id", "closesAt", "joined" FROM jp_client_list WHERE "closesAt" > now() ORDER BY "closesAt" LIMIT 1`,
  }));
}

export async function clientJoinList(userId: string, d: { listId: string; itemIds: string[]; shared: boolean; delivery: string; terms: boolean }) {
  const [r] = await asCustomer(userId, (tx) => tx.$queryRaw<{ r: string }[]>`
    SELECT jp_client_join_list(${d.listId}, ${d.itemIds}::text[], ${d.shared}, ${d.delivery}, ${d.terms}) AS r`);
  return r?.r ?? "";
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
