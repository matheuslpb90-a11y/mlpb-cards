import "server-only";
// MLPB Japão — cálculos e formatos (puro, sem banco).
// ⚠️ Este arquivo só roda no servidor ("server-only"). As funções de custo/preço só podem ser usadas no servidor e em telas de admin:
// o cliente nunca vê custo, ienes, câmbio, taxas, percentual nem margem.

export type JpConfig = {
  rate: number; // câmbio: R$ por ¥1 (ex.: 0,037)
  buyerPct: number; // taxa da compradora no Japão (%)
  marketPct: number; // percentual MLPB sobre a menor referência de mercado (%)
  minMarginPct: number; // margem mínima sobre o custo (%)
  costPerGram: number; // frete internacional estimado (R$ por grama) — só para estimar o frete do pacote; não entra no preço do item
  pixKey: string;
  motoArea: string; // onde a entrega por moto (Uber) atende
  sellerName: string; // identificação do fornecedor (Decreto 7.962/2013, art. 2º)
  sellerDoc: string;
  sellerAddress: string;
  sellerEmail: string;
  cardOn: boolean; // aceita cartão (InfinitePay)
  cardFeePct: number; // acréscimo pago pelo comprador no cartão (%)
};

export const JP_DEFAULTS: JpConfig = { rate: 0.037, buyerPct: 20, marketPct: 45, minMarginPct: 30, costPerGram: 0.14, pixKey: "", motoArea: "", sellerName: "", sellerDoc: "", sellerAddress: "", sellerEmail: "", cardOn: false, cardFeePct: 0 };

export type JpPriceInput = { yen: number; weightG: number; mypCents: number; ligaCents: number };
export type JpPriceResult = {
  yenCents: number; // ienes × câmbio
  buyerFeeCents: number; // taxa da compradora
  costCents: number; // custo do item (ienes + compradora; frete é cobrado à parte no envio)
  refCents: number; // menor referência (0 = sem referência)
  marketCents: number; // referência × percentual MLPB
  minCents: number; // custo × (1 + margem mínima)
  priceCents: number; // preço final (maior dos dois, arredondado para cima em R$ 0 ou 5)
  floorUsed: boolean; // a trava do preço mínimo decidiu o preço
  profitCents: number;
  profitPct: number; // lucro / preço
};

/** Arredonda para cima até o próximo valor terminado em 0 ou 5 (múltiplo de R$ 5,00). */
export function roundUp5(cents: number): number {
  if (cents <= 0) return 0;
  return Math.ceil(Math.round(cents) / 500) * 500;
}

export function jpPrice(i: JpPriceInput, cfg: Pick<JpConfig, "rate" | "buyerPct" | "marketPct" | "minMarginPct">): JpPriceResult {
  const yen = Math.max(0, Math.round(i.yen || 0));
  const yenCents = Math.round(yen * cfg.rate * 100);
  const buyerFeeCents = Math.round((yenCents * cfg.buyerPct) / 100);
  const costCents = yenCents + buyerFeeCents;
  const refs = [i.mypCents, i.ligaCents].filter((v) => v > 0);
  const refCents = refs.length ? Math.min(...refs) : 0;
  const marketCents = Math.round((refCents * cfg.marketPct) / 100);
  const minCents = Math.round(costCents * (1 + cfg.minMarginPct / 100));
  const priceCents = roundUp5(Math.max(marketCents, minCents));
  const profitCents = priceCents - costCents;
  return {
    yenCents,
    buyerFeeCents,
    costCents,
    refCents,
    marketCents,
    minCents,
    priceCents,
    floorUsed: minCents > marketCents,
    profitCents,
    profitPct: priceCents > 0 ? (profitCents / priceCents) * 100 : 0,
  };
}

/** Economia mostrada ao cliente: média das referências − preço final (se só houver uma, usa ela). */
export function jpSaving(priceCents: number, mypCents: number, ligaCents: number) {
  const refs = [mypCents, ligaCents].filter((v) => v > 0);
  if (!refs.length) return { cents: 0, pct: 0 };
  const avg = refs.reduce((a, b) => a + b, 0) / refs.length;
  const cents = Math.max(0, Math.round(avg) - priceCents);
  return { cents, pct: cents > 0 ? Math.round(((avg - priceCents) * 100) / avg) : 0 };
}

/**
 * Rateia um valor entre os itens na proporção do peso. A soma das partes é sempre exatamente o total
 * (os centavos que sobram do arredondamento vão para os itens com maior fração). Sem peso, divide por igual.
 */
export function splitByWeight(totalCents: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const w = weights.map((x) => Math.max(0, x || 0));
  const sum = w.reduce((a, b) => a + b, 0);
  const base = sum > 0 ? w : w.map(() => 1);
  const bsum = sum > 0 ? sum : n;
  const exact = base.map((x) => (totalCents * x) / bsum);
  const parts = exact.map(Math.floor);
  let rest = totalCents - parts.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; rest > 0; k = (k + 1) % n, rest--) parts[order[k][1]]++;
  return parts;
}


/** Custo real do item (para lucro): ienes × câmbio + taxa da compradora. O frete é repassado ao cliente no envio e o imposto ele paga aos Correios. */
export function jpRealCost(i: { yen: number; rate: number; buyerPct: number }) {
  const yenCents = Math.round(i.yen * i.rate * 100);
  const buyerFeeCents = Math.round((yenCents * i.buyerPct) / 100);
  return { yenCents, buyerFeeCents, costCents: yenCents + buyerFeeCents };
}

/** Frete estimado de um pacote pelo peso. */
export function jpShipEstimate(weightG: number, costPerGram: number) {
  return Math.round(Math.max(0, weightG) * costPerGram * 100);
}

/** Valor no cartão com a taxa paga pelo comprador (arredonda para cima). */
export function jpCardTotal(baseCents: number, feePct: number) {
  const total = Math.ceil(baseCents * (1 + Math.max(0, feePct) / 100));
  return { baseCents, feeCents: total - baseCents, totalCents: total };
}
