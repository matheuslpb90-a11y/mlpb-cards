import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Testes com banco: rodam só com TEST_DATABASE_URL (um Postgres de teste, NUNCA o de produção).
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const d = url ? describe : describe.skip;

d("leilão do site com banco", async () => {
  const { db } = await import("../src/lib/db");
  const core = await import("../src/lib/web-auction/core");
  const { priceLadder } = await import("../src/lib/web-auction/ladder");
  let users: string[] = [];
  let auctionId = "";

  const now = () => new Date();
  async function newItem(endsInMs = 3600_000) {
    return db.webAuctionItem.create({
      data: { auctionId, name: "Charizard", number: "4/102", pricesJson: JSON.stringify(priceLadder(20000)), marketCents: 20000, endsAt: new Date(Date.now() + endsInMs) },
    });
  }

  beforeAll(async () => {
    const mk = (n: number) => db.user.create({ data: { name: `Teste ${n} Silva`, email: `wa-test-${n}-${Date.now()}@x.com`, passwordHash: "x", phone: `6199${n}000000`.slice(0, 11), cpf: "", cep: "", street: "", number: "", neighborhood: "", city: "", state: "" } });
    users = (await Promise.all([1, 2, 3].map(mk))).map((u) => u.id);
  });
  beforeEach(async () => {
    const last = await db.webAuction.findFirst({ orderBy: { code: "desc" } });
    const a = await db.webAuction.create({ data: { code: (last?.code ?? 0) + 1, title: "Teste", opensAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3600_000), status: "OPEN" } });
    auctionId = a.id;
  });
  afterAll(async () => {
    await db.webAuctionVote.deleteMany({ where: { userId: { in: users } } });
    await db.invoice.deleteMany({ where: { name: { startsWith: "Teste " } } });
    await db.webAuction.deleteMany({ where: { title: "Teste" } });
    await db.notificationOutbox.deleteMany({});
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("dois votos simultâneos no mesmo valor: só um é aceito", async () => {
    const it0 = await newItem();
    const [a, b] = await Promise.all([core.placeVote(users[0], it0.id, 2), core.placeVote(users[1], it0.id, 2)]);
    const oks = [a, b].filter((r) => "ok" in r && r.ok);
    expect(oks.length).toBe(1);
    expect([a, b].some((r) => "error" in r && /primeiro|maior/.test(String(r.error)))).toBe(true);
    const fresh = await db.webAuctionItem.findUnique({ where: { id: it0.id } });
    expect(fresh?.currentIndex).toBe(2);
    expect(await db.webAuctionVote.count({ where: { itemId: it0.id } })).toBe(1);
  });

  it("líder não cobre a si mesmo; outro cobre e o anterior recebe aviso", async () => {
    const it0 = await newItem();
    expect(await core.placeVote(users[0], it0.id, 0)).toMatchObject({ ok: true });
    expect(await core.placeVote(users[0], it0.id, 1)).toMatchObject({ error: expect.stringMatching(/liderando/) });
    expect(await core.placeVote(users[1], it0.id, 1)).toMatchObject({ ok: true });
    const outbid = await db.notificationOutbox.findMany({ where: { type: "item.outbid", payloadJson: { contains: it0.id } } });
    expect(outbid.length).toBe(1);
    expect(JSON.parse(outbid[0].payloadJson).userId).toBe(users[0]);
  });

  it("Comprar agora encerra a carta, define o vencedor e gera o invoice", async () => {
    const it0 = await newItem();
    expect(await core.placeVote(users[2], it0.id, 4)).toMatchObject({ ok: true, buyNow: true });
    const fresh = await db.webAuctionItem.findUnique({ where: { id: it0.id } });
    expect(fresh).toMatchObject({ status: "SOLD", winnerUserId: users[2], winningCents: 26000 });
    expect(fresh?.invoiceId).toBeTruthy();
    expect(await core.placeVote(users[0], it0.id, 4)).toMatchObject({ error: expect.stringMatching(/terminou/) });
    expect(await db.notificationOutbox.count({ where: { type: "item.bought_now", payloadJson: { contains: it0.id } } })).toBe(1);
  });

  it("encerramento idempotente: rodar duas vezes não cria dois invoices nem dois avisos", async () => {
    const it0 = await newItem(2000);
    await core.placeVote(users[0], it0.id, 3);
    const unsold = await newItem(2000);
    await new Promise((r) => setTimeout(r, 2200));
    await core.webAuctionTick(now());
    await core.webAuctionTick(now());
    await Promise.all([core.webAuctionTick(now()), core.webAuctionTick(now())]);
    const fresh = await db.webAuctionItem.findUnique({ where: { id: it0.id } });
    expect(fresh).toMatchObject({ status: "SOLD", winnerUserId: users[0], winningCents: 23000 });
    expect(await db.invoice.count({ where: { webAuctionId: auctionId } })).toBe(1);
    expect(await db.notificationOutbox.count({ where: { type: "item.won", payloadJson: { contains: it0.id } } })).toBe(1);
    expect((await db.webAuctionItem.findUnique({ where: { id: unsold.id } }))?.status).toBe("UNSOLD");
    expect(await db.notificationOutbox.count({ where: { type: "auction.ended", payloadJson: { contains: auctionId } } })).toBe(1);
  });

  it("gera os eventos da fila (lance) junto com o voto", async () => {
    const it0 = await newItem();
    await core.placeVote(users[1], it0.id, 0);
    expect(await db.notificationOutbox.count({ where: { type: "item.bid", payloadJson: { contains: it0.id } } })).toBe(1);
  });

  it("admin anula voto: a carta volta para o voto anterior", async () => {
    const it0 = await newItem();
    await core.placeVote(users[0], it0.id, 0);
    await core.placeVote(users[1], it0.id, 2);
    const v = await db.webAuctionVote.findFirst({ where: { itemId: it0.id, userId: users[1] } });
    expect(await core.voidVote(v!.id, "admin")).toMatchObject({ ok: true });
    const fresh = await db.webAuctionItem.findUnique({ where: { id: it0.id } });
    expect(fresh).toMatchObject({ currentIndex: 0, leaderUserId: users[0] });
  });
});
