import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { phoneKey } from "./phone";

// Carteira MLPB: crédito (R$, em centavos) e fretes grátis, por telefone.
type Tx = Prisma.TransactionClient;
export type WalletKind = "CREDITO" | "FRETE";

export async function walletBalance(phone: string, tx: Tx | typeof db = db) {
  const k = phoneKey(phone);
  const rows = await tx.walletEntry.groupBy({ by: ["kind"], where: { phone: k }, _sum: { amount: true } });
  const get = (kind: WalletKind) => Math.max(0, rows.find((r) => r.kind === kind)?._sum.amount ?? 0);
  return { credit: get("CREDITO"), frete: get("FRETE") };
}

/** Trava a carteira dessa pessoa até o fim da transação (dois pagamentos ao mesmo tempo não gastam o mesmo crédito). */
async function lock(tx: Tx, phone: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"wallet:" + phoneKey(phone)}))`;
}

/** Lança na carteira. Com refId, não lança duas vezes a mesma coisa. */
export async function walletAdd(x: { phone: string; name?: string; kind: WalletKind; amount: number; reason: string; refId?: string }, tx?: Tx) {
  const run = async (t: Tx) => {
    const k = phoneKey(x.phone);
    if (x.refId && (await t.walletEntry.findFirst({ where: { phone: k, refId: x.refId, kind: x.kind } }))) return { ok: false as const, reason: "já lançado" };
    await lock(t, k);
    if (x.amount < 0) {
      const bal = await walletBalance(k, t);
      if ((x.kind === "CREDITO" ? bal.credit : bal.frete) + x.amount < 0) return { ok: false as const, reason: "saldo insuficiente" };
    }
    await t.walletEntry.create({ data: { phone: k, name: x.name ?? "", kind: x.kind, amount: Math.round(x.amount), reason: x.reason, refId: x.refId ?? "" } });
    return { ok: true as const };
  };
  return tx ? run(tx) : db.$transaction(run);
}

/** Usa o crédito disponível (até `maxCents`). Devolve quanto foi usado. */
export async function spendCredit(tx: Tx, phone: string, maxCents: number, reason: string, refId: string) {
  await lock(tx, phone);
  const { credit } = await walletBalance(phone, tx);
  const use = Math.min(credit, Math.max(0, maxCents));
  if (use > 0) await tx.walletEntry.create({ data: { phone: phoneKey(phone), kind: "CREDITO", amount: -use, reason, refId } });
  return use;
}

/** Usa 1 frete grátis, se tiver. */
export async function spendFreeShipping(tx: Tx, phone: string, reason: string, refId: string) {
  await lock(tx, phone);
  const { frete } = await walletBalance(phone, tx);
  if (frete < 1) return false;
  await tx.walletEntry.create({ data: { phone: phoneKey(phone), kind: "FRETE", amount: -1, reason, refId } });
  return true;
}

/** Devolve o que foi usado num pagamento cancelado (idempotente pelo refId de devolução). */
export async function refundWallet(phone: string, kind: WalletKind, amount: number, reason: string, refId: string) {
  if (amount <= 0) return;
  await walletAdd({ phone, kind, amount, reason, refId });
}

export async function walletHistory(phone: string, take = 50) {
  return db.walletEntry.findMany({ where: { phone: phoneKey(phone) }, orderBy: { createdAt: "desc" }, take });
}
