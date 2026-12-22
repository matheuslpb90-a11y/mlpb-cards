import { describe, expect, it } from "vitest";
import { jpPrice, jpSaving, jpShipEstimate, roundUp5, splitByWeight, JP_DEFAULTS } from "@/lib/jp/pricing";
import { formatReais, formatYen } from "@/lib/jp/format";

describe("MLPB Japão — preço", () => {
  it("arredonda para cima até o próximo valor terminado em 0 ou 5", () => {
    expect(roundUp5(12301)).toBe(12500);
    expect(roundUp5(12500)).toBe(12500);
    expect(roundUp5(12001)).toBe(12500);
    expect(roundUp5(1)).toBe(500);
    expect(roundUp5(0)).toBe(0);
  });

  it("usa o preço pelo mercado quando ele passa do mínimo", () => {
    // custo = 10000 × 0,037 × 1,2 = R$ 444,00 (o frete é cobrado à parte no envio)
    const r = jpPrice({ yen: 10000, weightG: 50, mypCents: 150000, ligaCents: 140000 }, JP_DEFAULTS);
    expect(r.costCents).toBe(44400);
    expect(r.refCents).toBe(140000);
    expect(r.marketCents).toBe(63000); // 45% de R$ 1.400
    expect(r.minCents).toBe(57720); // custo × 1,3
    expect(r.priceCents).toBe(63000);
    expect(r.floorUsed).toBe(false);
  });

  it("aciona a trava de preço mínimo", () => {
    const r = jpPrice({ yen: 10000, weightG: 50, mypCents: 50000, ligaCents: 0 }, JP_DEFAULTS);
    expect(r.marketCents).toBe(22500);
    expect(r.floorUsed).toBe(true);
    expect(r.priceCents).toBe(58000); // 577,20 → 580,00
  });

  it("sem referência, fica no preço mínimo", () => {
    const r = jpPrice({ yen: 1000, weightG: 0, mypCents: 0, ligaCents: 0 }, JP_DEFAULTS);
    expect(r.refCents).toBe(0);
    expect(r.priceCents).toBe(roundUp5(Math.round(4440 * 1.3)));
  });

  it("economia = média das referências − preço (ou só a que existir)", () => {
    expect(jpSaving(63000, 150000, 140000)).toEqual({ cents: 82000, pct: 57 });
    expect(jpSaving(63000, 0, 140000)).toEqual({ cents: 77000, pct: 55 });
    expect(jpSaving(63000, 0, 0)).toEqual({ cents: 0, pct: 0 });
    expect(jpSaving(70000, 60000, 0)).toEqual({ cents: 0, pct: 0 });
  });

  it("rateio por peso fecha o total exato", () => {
    const p = splitByWeight(10001, [100, 200, 300]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(10001);
    expect(p).toEqual([1667, 3334, 5000]);
    expect(splitByWeight(100, [0, 0, 0])).toEqual([34, 33, 33]);
    expect(splitByWeight(0, [10])).toEqual([0]);
  });

  it("frete estimado pelo peso", () => {
    expect(jpShipEstimate(500, 0.14)).toBe(7000);
    expect(jpShipEstimate(-1, 0.14)).toBe(0);
  });

  it("formatos", () => {
    expect(formatReais(123456)).toBe("R$ 1.234,56");
    expect(formatReais(5)).toBe("R$ 0,05");
    expect(formatYen(12345)).toBe("¥12.345");
  });
});
