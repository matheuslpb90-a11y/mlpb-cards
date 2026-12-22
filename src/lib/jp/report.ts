import { JP_CONDITION_LABEL, JP_DELIVERY_LABEL, JP_DELIVERY_STATUS_LABEL, JP_ITEM_LABEL, jpDeliverySentLabel } from "./format";
import type { Cell, Sheet } from "./xlsx";

type Pkg = { id: string; code: string; shared: boolean; sentAt: Date | null; status: string };
type Charge = {
  packageId: string;
  freightCents: number;
  taxCents: number;
  nationalCents: number;
  amountCents: number;
  paidAt: Date | null;
  delivery: string;
  deliveryStatus: string;
  tracking: string;
  sentAt: Date | null;
};

/**
 * Relatório do CLIENTE: data, item, condição, quantidade, valor pago, economia, status, rastreio, caixa e tipo de caixa.
 */
export function clientSheet(
  items: { createdAt: Date; name: string; condition: string; quantity: number; priceCents: number; savingsCents: number; savingsPct: number; paidAt: Date | null; status: string; tracking: string; packageId: string | null }[],
  pkgs: Pkg[] = [],
): Sheet {
  const pk = new Map(pkgs.map((p) => [p.id, p]));
  return {
    name: "Meus itens",
    header: ["Data", "Item", "Condição", "Quantidade", "Valor pago", "Economia", "Economia (%)", "Pagamento", "Status", "Caixa", "Tipo de caixa", "Rastreio"],
    rows: items.map((i) => {
      const p = i.packageId ? pk.get(i.packageId) : undefined;
      return [
        { date: i.createdAt },
        i.name,
        JP_CONDITION_LABEL[i.condition] ?? i.condition,
        i.quantity,
        { money: i.priceCents },
        { money: i.savingsCents },
        i.savingsPct,
        i.paidAt ? "Pago" : "Pendente",
        JP_ITEM_LABEL[i.status] ?? i.status,
        p ? `#${p.code}` : "",
        p ? (p.shared ? "Compartilhada" : "Só minha") : "",
        i.tracking,
      ];
    }),
  };
}

/** Envio por caixa (a parte do cliente): frete internacional, imposto, frete nacional e total. */
export function clientFreightSheet(pkgs: Pkg[], charges: Charge[]): Sheet {
  return {
    name: "Envios",
    header: ["Caixa", "Tipo de caixa", "Saiu do Japão", "Frete internacional", "Imposto", "Frete nacional/entrega", "Total", "Pagamento", "Entrega", "Situação", "Rastreio"],
    rows: pkgs.flatMap((p) => {
      const c = charges.find((x) => x.packageId === p.id);
      if (!c) return [];
      return [
        [
          `#${p.code}`,
          p.shared ? "Compartilhada" : "Só minha",
          p.sentAt ? { date: p.sentAt } : "",
          { money: c.freightCents },
          { money: c.taxCents },
          { money: c.nationalCents },
          { money: c.amountCents },
          c.paidAt ? "Pago" : "Pendente",
          JP_DELIVERY_LABEL[c.delivery] ?? c.delivery,
          c.deliveryStatus === "ENVIADO" ? jpDeliverySentLabel(c.delivery) : JP_DELIVERY_STATUS_LABEL[c.deliveryStatus] ?? c.deliveryStatus,
          c.tracking,
        ] as Cell[],
      ];
    }),
  };
}

/** "2026-01-31" → início/fim do dia em Brasília. */
export function periodFromParams(de?: string | null, ate?: string | null) {
  const ok = (s?: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const from = ok(de) ? new Date(`${de}T00:00:00-03:00`) : null;
  const to = ok(ate) ? new Date(`${ate}T23:59:59.999-03:00`) : null;
  return { from, to };
}

export function monthKey(d: Date) {
  const b = new Date(d.getTime() - 3 * 3600_000);
  return `${b.getUTCFullYear()}-${String(b.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type { Cell, Sheet };
