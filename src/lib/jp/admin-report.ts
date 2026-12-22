import "server-only";
import { asAdmin } from "./db";
import { usersById } from "./admin-data";
import { JP_CONDITION_LABEL, JP_ITEM_LABEL, JP_PACKAGE_LABEL } from "./format";
import { jpRealCost, jpSaving } from "./pricing";
import { monthKey } from "./report";
import type { Sheet } from "./xlsx";

type Agg = { key: string; label: string; items: number; revenue: number; received: number; cost: number; profit: number; saving: number; floor: number };
const empty = (key: string, label: string): Agg => ({ key, label, items: 0, revenue: 0, received: 0, cost: 0, profit: 0, saving: 0, floor: 0 });

/** Relatório completo do admin (faturamento, custo real, lucro, economia), no período pela data do item. */
export async function jpAdminReport(from: Date | null, to: Date | null) {
  const items = await asAdmin((tx) =>
    tx.jpItem.findMany({ where: { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }, orderBy: { createdAt: "asc" } }),
  );
  const users = await usersById(items.map((i) => i.userId));
  const pk = await asAdmin((tx) => tx.jpPackage.findMany({ where: { id: { in: items.flatMap((i) => (i.packageId ? [i.packageId] : [])) } }, select: { id: true, code: true, tracking: true } }));
  const pkg = new Map(pk.map((p) => [p.id, p]));

  const rows = items.map((i) => {
    const c = jpRealCost(i);
    const s = jpSaving(i.priceCents, i.mypCents, i.ligaCents);
    return { i, c, s, profit: i.priceCents - c.costCents, customer: users.get(i.userId)?.name ?? i.userId };
  });
  const total = empty("total", "Total");
  const byMonth = new Map<string, Agg>();
  const byClient = new Map<string, Agg>();
  for (const r of rows) {
    const m = monthKey(r.i.createdAt);
    for (const a of [total, byMonth.get(m) ?? byMonth.set(m, empty(m, m)).get(m)!, byClient.get(r.i.userId) ?? byClient.set(r.i.userId, empty(r.i.userId, r.customer)).get(r.i.userId)!]) {
      a.items++;
      a.revenue += r.i.priceCents;
      if (r.i.paidAt) a.received += r.i.priceCents;
      a.cost += r.c.costCents;
      a.profit += r.profit;
      a.saving += r.s.cents;
      if (r.i.floorUsed) a.floor++;
    }
  }
  const pct = (a: { profit: number; revenue: number }) => (a.revenue ? Math.round((a.profit / a.revenue) * 1000) / 10 : 0);
  const aggSheet = (name: string, first: string, list: Agg[]): Sheet => ({
    name,
    header: [first, "Itens", "Faturamento", "Recebido", "Custo", "Lucro", "Lucro (%)", "Economia entregue", "Travas de preço mínimo"],
    rows: list.map((a) => [a.label, a.items, { money: a.revenue }, { money: a.received }, { money: a.cost }, { money: a.profit }, pct(a), { money: a.saving }, a.floor]),
  });
  const itemSheet: Sheet = {
    name: "Por item",
    header: ["Data", "Cliente", "Item", "Condição", "Quantidade", "Peso (g)", "Ienes", "Câmbio", "Valor no Japão", "Taxa compradora", "Custo", "MYP", "Liga", "Preço final", "Lucro", "Lucro (%)", "Economia ao cliente", "Trava preço mínimo", "Preço manual", "Pagamento", "Status", "Pacote", "Rastreio"],
    rows: rows.map(({ i, c, s, profit, customer }) => [
      { date: i.createdAt }, customer, i.name, JP_CONDITION_LABEL[i.condition] ?? i.condition, i.quantity, i.weightG, { yen: i.yen }, i.rate,
      { money: c.yenCents }, { money: c.buyerFeeCents }, { money: c.costCents },
      { money: i.mypCents }, { money: i.ligaCents }, { money: i.priceCents }, { money: profit }, pct({ profit, revenue: i.priceCents }), { money: s.cents },
      i.floorUsed ? "SIM" : "", i.priceOverride ? "SIM" : "", i.paidAt ? "Confirmado" : "Pendente", JP_ITEM_LABEL[i.status] ?? i.status,
      i.packageId ? pkg.get(i.packageId)?.code ?? "" : "", i.packageId ? pkg.get(i.packageId)?.tracking ?? "" : "",
    ]),
  };
  // frete, imposto e frete nacional são repassados ao cliente (não são faturamento de item); controle por caixa
  const pkAll = await asAdmin((tx) => tx.jpPackage.findMany({ where: { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }, orderBy: { createdAt: "asc" } }));
  const ch = await asAdmin((tx) => tx.jpShipCharge.findMany({ where: { packageId: { in: pkAll.map((p) => p.id) } } }));
  const sum = (l: typeof ch, f: (x: (typeof ch)[number]) => number) => l.reduce((a, x) => a + f(x), 0);
  const freightSheet: Sheet = {
    name: "Envios",
    header: ["Caixa", "Data", "Tipo", "Clientes", "Frete internacional", "Imposto", "Frete nacional", "Total cobrado", "Recebido", "Entregues", "Status", "Rastreio internacional"],
    rows: pkAll.map((p) => {
      const c = ch.filter((x) => x.packageId === p.id);
      return [
        `#${p.code}`, { date: p.createdAt }, p.shared ? "Compartilhada" : "Exclusiva", c.length,
        { money: p.shipTotalCents }, { money: p.taxTotalCents }, { money: sum(c, (x) => x.nationalCents) }, { money: sum(c, (x) => x.amountCents) },
        { money: sum(c.filter((x) => x.paidAt), (x) => x.amountCents) }, `${c.filter((x) => x.deliveryStatus === "ENTREGUE").length}/${c.length}`,
        JP_PACKAGE_LABEL[p.status] ?? p.status, p.tracking,
      ];
    }),
  };
  const months = [...byMonth.values()].sort((a, b) => a.key.localeCompare(b.key));
  const ranking = [...byClient.values()].sort((a, b) => b.revenue - a.revenue);
  return {
    total,
    totalPct: pct(total),
    months,
    ranking,
    floorItems: rows.filter((r) => r.i.floorUsed),
    sheets: { fretes: freightSheet, itens: itemSheet, clientes: aggSheet("Por cliente (ranking)", "Cliente", ranking), meses: aggSheet("Por mês", "Mês", months), resumo: aggSheet("Resumo", "Período", [total]) },
  };
}
