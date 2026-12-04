// Preferências de notificação do cliente: o que quer receber e por onde (celular / WhatsApp).
export const NOTIFY_EVENTS = [
  { key: "outbid", label: "⚠️ Cobriram meu lance", hint: "alguém votou acima de você numa carta", push: true, whats: true },
  { key: "won", label: "🏆 Arrematei uma carta", hint: "com o link para pagar", push: true, whats: true },
  { key: "watch", label: "👀 Carta da minha lista de desejos acabando", hint: "10 minutos antes", push: true, whats: true },
  { key: "payReminder", label: "⏰ Lembrete de pagamento", hint: "24 h e 2 h antes do prazo", push: true, whats: true },
  { key: "payExpired", label: "❌ Prazo de pagamento vencido", hint: "", push: true, whats: true },
  { key: "auctionOpened", label: "🔥 Abriu um leilão novo no site", hint: "", push: true, whats: false },
  { key: "auctionEnding", label: "⏳ Leilão acabando", hint: "falta 1 h e 10 min", push: false, whats: false },
] as const;
export type NotifyEvent = (typeof NOTIFY_EVENTS)[number]["key"];
export type NotifyPrefs = Record<NotifyEvent, { push: boolean; whats: boolean }>;

export function readPrefs(json: string | null | undefined): NotifyPrefs {
  let saved: Partial<NotifyPrefs> = {};
  try { saved = json ? JSON.parse(json) : {}; } catch {}
  return Object.fromEntries(NOTIFY_EVENTS.map((e) => [e.key, { push: saved[e.key]?.push ?? e.push, whats: saved[e.key]?.whats ?? e.whats }])) as NotifyPrefs;
}
