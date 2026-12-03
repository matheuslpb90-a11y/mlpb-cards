import { describe, expect, it } from "vitest";
import { maskName, priceLadder, validLadder, voteBlockReason, extendedEnd } from "../src/lib/web-auction/ladder";

describe("escada de valores", () => {
  it("M = R$ 200,00 → −20%, −10%, mercado, +15%, +30%", () => {
    expect(priceLadder(20000)).toEqual([16000, 18000, 20000, 23000, 26000]);
  });
  it("arredonda para o centavo, meio para cima", () => {
    // 12345 × 1,15 = 14196,75 → 14197 ; 12345 × 0,8 = 9876 ; 12345 × 0,9 = 11110,5 → 11111
    expect(priceLadder(12345)).toEqual([9876, 11111, 12345, 14197, 16049]);
  });
  it("valida ordem estritamente crescente", () => {
    expect(validLadder([1, 2, 3, 4, 5])).toBe(true);
    expect(validLadder([1, 2, 2, 4, 5])).toBe(false);
    expect(validLadder([1, 2, 3, 4])).toBe(false);
  });
});

describe("regras de voto", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const base = {
    now,
    auction: { status: "OPEN", opensAt: new Date("2026-12-01T10:00:00Z") },
    item: { status: "OPEN", endsAt: new Date("2026-12-02T10:00:00Z"), currentIndex: 1, leaderUserId: "outro" },
    userId: "eu",
    priceIndex: 2,
  };
  it("aceita valor maior que o atual", () => expect(voteBlockReason(base)).toBeNull());
  it("bloqueia valor igual ou menor", () => {
    expect(voteBlockReason({ ...base, priceIndex: 1 })).toMatch(/maior/);
    expect(voteBlockReason({ ...base, priceIndex: 0 })).toMatch(/maior/);
  });
  it("bloqueia antes da abertura", () => {
    expect(voteBlockReason({ ...base, auction: { status: "OPEN", opensAt: new Date("2026-12-01T13:00:00Z") } })).toMatch(/aberto/);
    expect(voteBlockReason({ ...base, auction: { status: "SCHEDULED", opensAt: base.auction.opensAt } })).toMatch(/aberto/);
  });
  it("bloqueia depois do encerramento", () => {
    expect(voteBlockReason({ ...base, item: { ...base.item, endsAt: new Date("2026-12-01T11:59:59Z") } })).toMatch(/terminou/);
    expect(voteBlockReason({ ...base, item: { ...base.item, status: "SOLD" } })).toMatch(/terminou/);
  });
  it("bloqueia quem já lidera", () => {
    expect(voteBlockReason({ ...base, item: { ...base.item, leaderUserId: "eu" } })).toMatch(/liderando/);
  });
  it("bloqueia posição inválida", () => expect(voteBlockReason({ ...base, priceIndex: 7 })).toMatch(/inválido/));
  it("mascara o nome do líder", () => expect(maskName("Thiago Souza")).toBe("Thi***"));
  it("prorrogação só quando ligada e nos últimos segundos", () => {
    const end = new Date(now.getTime() + 20_000);
    expect(extendedEnd(now, end, 0)).toBeNull();
    expect(extendedEnd(now, end, 60)?.getTime()).toBe(now.getTime() + 60_000);
    expect(extendedEnd(now, new Date(now.getTime() + 120_000), 60)).toBeNull();
  });
});
