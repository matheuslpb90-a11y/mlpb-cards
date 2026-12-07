import { afterAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const d = url ? describe : describe.skip;

d("carteira MLPB", async () => {
  const { db } = await import("../src/lib/db");
  const w = await import("../src/lib/wallet");
  const phone = `55619${String(Date.now()).slice(-7)}`;
  afterAll(async () => {
    await db.walletEntry.deleteMany({ where: { phone: { startsWith: phone.slice(0, 4) }, name: "TESTE" } });
    await db.walletEntry.deleteMany({ where: { reason: { startsWith: "teste" } } });
    await db.invoice.deleteMany({ where: { name: "TESTE CARTEIRA" } });
    await db.$disconnect();
  });

  it("lança crédito e frete; refId não duplica", async () => {
    await w.walletAdd({ phone, name: "TESTE", kind: "CREDITO", amount: 10000, reason: "teste prêmio", refId: "T1" });
    expect((await w.walletAdd({ phone, name: "TESTE", kind: "CREDITO", amount: 10000, reason: "teste prêmio", refId: "T1" })).ok).toBe(false);
    await w.walletAdd({ phone, name: "TESTE", kind: "FRETE", amount: 1, reason: "teste frete" });
    expect(await w.walletBalance(phone)).toEqual({ credit: 10000, frete: 1 });
  });

  it("não deixa tirar mais do que tem", async () => {
    expect((await w.walletAdd({ phone, kind: "CREDITO", amount: -20000, reason: "teste" })).ok).toBe(false);
  });

  it("dois pagamentos ao mesmo tempo não gastam o mesmo crédito", async () => {
    const spend = () => db.$transaction((tx) => w.spendCredit(tx, phone, 8000, "teste gasto", `S-${Math.random()}`));
    const [a, b] = await Promise.all([spend(), spend()]);
    expect(a + b).toBe(10000); // 8000 + o que sobrou (2000)
    expect((await w.walletBalance(phone)).credit).toBe(0);
  });

  it("frete grátis: usa 1 e não deixa usar o que não tem", async () => {
    expect(await db.$transaction((tx) => w.spendFreeShipping(tx, phone, "teste", "F1"))).toBe(true);
    expect(await db.$transaction((tx) => w.spendFreeShipping(tx, phone, "teste", "F2"))).toBe(false);
  });

  it("devolução é idempotente", async () => {
    await w.refundWallet(phone, "CREDITO", 3000, "teste devolução", "R1");
    await w.refundWallet(phone, "CREDITO", 3000, "teste devolução", "R1");
    expect((await w.walletBalance(phone)).credit).toBe(3000);
  });

  it("invoice pago inteiro com crédito fica PAGO", async () => {
    const { markInvoicePaid } = await import("../src/lib/auctions");
    const last = await db.invoice.findFirst({ orderBy: { code: "desc" } });
    const inv = await db.invoice.create({ data: { code: (last?.code ?? 5000) + 1, phone, name: "TESTE CARTEIRA", itemsJson: "[]", totalCents: 2500, dueAt: new Date(Date.now() + 86400_000) } });
    const used = await db.$transaction(async (tx) => {
      const n = await w.spendCredit(tx, phone, inv.totalCents, "teste invoice", `INV-${inv.code}`);
      await tx.invoice.update({ where: { id: inv.id }, data: { creditCents: { increment: n } } });
      return n;
    });
    expect(used).toBe(2500);
    await markInvoicePaid(inv.code, { transactionNsu: "CREDITO", silent: true });
    expect((await db.invoice.findUnique({ where: { id: inv.id } }))?.status).toBe("PAGO");
    expect((await w.walletBalance(phone)).credit).toBe(500);
  });
});
