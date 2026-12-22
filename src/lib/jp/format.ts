// MLPB Japão — formatos e rótulos (seguro para o cliente: sem custo, ienes, câmbio, margem nem referências).

export function formatYen(yen: number): string {
  return `¥${Math.round(yen).toLocaleString("pt-BR")}`;
}

/** R$ 1.234,56 */
export function formatReais(cents: number): string {
  const neg = cents < 0;
  const v = Math.abs(Math.round(cents));
  const int = Math.floor(v / 100).toLocaleString("pt-BR");
  return `${neg ? "-" : ""}R$ ${int},${String(v % 100).padStart(2, "0")}`;
}

export function formatRate(rate: number): string {
  return `R$ ${rate.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
}

export function formatPct(p: number): string {
  return `${p.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

/** "0,0365" / "0.0365" / "1.234,5" → número */
export function parseDecimal(s: string): number | null {
  const t = String(s ?? "").trim().replace(/[R$¥%\s]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const JP_CONDITIONS = ["NM", "SP", "MP", "HP", "LACRADO"] as const;
export const JP_CONDITION_LABEL: Record<string, string> = { NM: "NM", SP: "SP", MP: "MP", HP: "HP", LACRADO: "Lacrado" };

export const JP_ITEM_STATUS = ["COMPRADO", "A_CAMINHO", "ARMAZEM", "NA_LISTA", "ENVIADO", "NO_BRASIL", "ENTREGUE"] as const;
export const JP_ITEM_LABEL: Record<string, string> = {
  COMPRADO: "Comprado",
  A_CAMINHO: "A caminho do fornecedor",
  ARMAZEM: "Chegou no fornecedor",
  NA_LISTA: "Na lista de envio",
  ENVIADO: "Enviado",
  NO_BRASIL: "No Brasil (aguardando imposto)",
  ENTREGUE: "Entregue",
};
/** Status que o admin muda à mão (os demais vêm da lista de envio e do pacote). */
export const JP_ITEM_MANUAL = ["COMPRADO", "A_CAMINHO", "ARMAZEM"] as const;

export const JP_PACKAGE_STATUS = ["ABERTO", "COBRANDO", "ENVIADO", "NO_BRASIL", "ENTREGUE"] as const;
export const JP_PACKAGE_LABEL: Record<string, string> = {
  ABERTO: "Aguardando pesagem",
  COBRANDO: "Aguardando pagamento do frete",
  ENVIADO: "Enviado",
  NO_BRASIL: "No Brasil (aguardando imposto)",
  ENTREGUE: "Entregue",
};

export const JP_REQUEST_LABEL: Record<string, string> = { AGUARDANDO: "Aguardando cotação", COTADO: "Cotado", ACEITO: "Aceito", RECUSADO: "Recusado" };

/** Quanto o cliente já pagou e quanto falta. */
export function jpBalance(items: { priceCents: number; paidAt: Date | string | null }[]) {
  let paid = 0;
  let pending = 0;
  for (const i of items) {
    if (i.paidAt) paid += i.priceCents;
    else pending += i.priceCents;
  }
  return { paid, pending };
}

export const MINHAS_IMPORTACOES_URL = "https://www.correios.com.br/receber/encomenda/minhas-importacoes";

export function formatCpf(cpf: string): string {
  const d = cpf.replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
}

export function correiosLink(code: string): string {
  return `https://rastreamento.correios.com.br/app/index.php?objetos=${encodeURIComponent(code.trim())}`;
}
