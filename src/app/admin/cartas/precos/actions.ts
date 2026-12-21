"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { saveMarketConfig, type MarketConfig } from "@/lib/market-prices";

export async function saveMarketConfigAction(c: MarketConfig) {
  await requireAdmin();
  const factor = Math.min(300, Math.max(10, Math.round(Number(c.factor) || 100)));
  const minDiff = Math.min(100, Math.max(0, Math.round(Number(c.minDiff) || 0)));
  const round = (["none", "int", "90"] as const).includes(c.round) ? c.round : "none";
  await saveMarketConfig({ factor, minDiff, round });
  revalidatePath("/admin/cartas/precos");
}

/** Faz o cron consultar de novo todas as cartas (aos poucos). */
export async function refreshMarketAction() {
  await requireAdmin();
  const value = new Date().toISOString();
  await db.setting.upsert({ where: { key: "marketForce" }, create: { key: "marketForce", value }, update: { value } });
  revalidatePath("/admin/cartas/precos");
}

export async function applyPricesAction(items: { id: string; cents: number }[]): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  const valid = items.filter((i) => typeof i.id === "string" && Number.isInteger(i.cents) && i.cents > 0 && i.cents < 100_000_00);
  if (!valid.length) return { error: "Nenhuma carta marcada." };
  for (let i = 0; i < valid.length; i += 20) {
    await db.$transaction(valid.slice(i, i + 20).map((v) => db.card.update({ where: { id: v.id }, data: { priceCents: v.cents } })));
  }
  await logActivity("prices_market", `Atualizou o preço de ${valid.length} carta(s) pelo mercado (MYP)`);
  revalidatePath("/");
  revalidatePath("/admin/cartas");
  revalidatePath("/admin/cartas/precos");
  return { ok: `Preço atualizado em ${valid.length} carta(s).` };
}
