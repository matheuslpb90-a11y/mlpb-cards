// Leilão do site — regras puras (sem banco), fáceis de testar.

/** Escada de valores sobre o valor de mercado (M): −20%, −10%, mercado, +15%, +30% (Comprar agora). Em pontos-base (10000 = 100%). */
export const AUCTION_PRICE_STEPS_BP = [8000, 9000, 10000, 11500, 13000] as const;
export const BUY_NOW_INDEX = AUCTION_PRICE_STEPS_BP.length - 1;

/** Prorrogação: voto nos últimos N segundos estende a carta para agora + N (0 = desligado). */
export const AUCTION_EXTENSION_SECONDS = Math.max(0, Number(process.env.AUCTION_EXTENSION_SECONDS ?? 0) || 0);
/** Prazo para pagar o arremate. */
export const AUCTION_PAYMENT_DEADLINE_HOURS = Math.max(1, Number(process.env.AUCTION_PAYMENT_DEADLINE_HOURS ?? 48) || 48);

/** Os 5 valores em centavos inteiros, arredondados meio para cima. Ex.: 20000 → [16000, 18000, 20000, 23000, 26000]. */
export function priceLadder(marketCents: number, steps: readonly number[] = AUCTION_PRICE_STEPS_BP): number[] {
  const m = Math.round(marketCents);
  return steps.map((bp) => Math.floor((m * bp + 5000) / 10000));
}

/** Os 5 valores precisam existir, ser positivos e estritamente crescentes. */
export function validLadder(prices: unknown): prices is number[] {
  return (
    Array.isArray(prices) &&
    prices.length === AUCTION_PRICE_STEPS_BP.length &&
    prices.every((p) => Number.isInteger(p) && p > 0) &&
    prices.every((p, i) => i === 0 || p > prices[i - 1])
  );
}

export type VoteCheck = {
  now: Date;
  auction: { status: string; opensAt: Date };
  item: { status: string; endsAt: Date; currentIndex: number; leaderUserId: string | null };
  userId: string;
  priceIndex: number;
};

/** Motivo para recusar um voto (ou null se pode votar). O servidor decide tudo; o navegador só manda carta + posição. */
export function voteBlockReason({ now, auction, item, userId, priceIndex }: VoteCheck): string | null {
  if (!Number.isInteger(priceIndex) || priceIndex < 0 || priceIndex > BUY_NOW_INDEX) return "Valor inválido.";
  if (auction.status !== "OPEN" || now < auction.opensAt) return "Este leilão ainda não está aberto.";
  if (item.status !== "OPEN" || now >= item.endsAt) return "A votação desta carta já terminou.";
  if (item.leaderUserId === userId) return "Você já está liderando esta carta.";
  if (priceIndex <= item.currentIndex) return "Escolha um valor maior que o atual.";
  return null;
}

/** "thiago" → "thi***" (para mostrar o líder sem expor o nome). */
export function maskName(name: string) {
  const first = (name || "").trim().split(/\s+/)[0] ?? "";
  return first ? `${first.slice(0, 3)}***` : "***";
}

/** Novo encerramento da carta com prorrogação (ou null se não muda). */
export function extendedEnd(now: Date, endsAt: Date, seconds = AUCTION_EXTENSION_SECONDS): Date | null {
  if (seconds <= 0) return null;
  return endsAt.getTime() - now.getTime() < seconds * 1000 ? new Date(now.getTime() + seconds * 1000) : null;
}
