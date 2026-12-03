/** Interruptor do leilão do site: com AUCTIONS_ENABLED=1 fica aberto ao público; sem ele, só admins veem (modo teste). */
export const auctionsEnabled = () => /^(1|true|on|sim)$/i.test(process.env.AUCTIONS_ENABLED ?? "");

export const WA_STATUS: Record<string, string> = { DRAFT: "Rascunho", SCHEDULED: "Agendado", OPEN: "Ao vivo", ENDED: "Encerrado", CANCELLED: "Cancelado" };
export const ITEM_STATUS: Record<string, string> = { OPEN: "Aberta", SOLD: "Vendida", UNSOLD: "Sem lances", PAYMENT_EXPIRED: "Pagamento vencido", CANCELLED: "Cancelada" };
