"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { brt } from "@/lib/auction-draft";
import { addExternalPurchase, deliverPrizes, recomputeEvent, type Medal, type Prize } from "@/lib/pokedex";
import { normalizeCardName } from "@/lib/pokedex/match";

const done = () => { revalidatePath("/admin/pokedex"); revalidatePath("/pokedex"); };

export type EventInput = { id?: string; title: string; region: string; dexFrom: number; dexTo: number; startDate: string; startTime: string; endDate: string; endTime: string; public: boolean; prizes: Prize[]; medals: Medal[] };

export async function saveDexEventAction(x: EventInput) {
  await requireAdmin();
  if (!x.title.trim()) return { error: "Informe o nome do evento." };
  const startsAt = brt(x.startDate, x.startTime), endsAt = brt(x.endDate, x.endTime);
  if (!(endsAt > startsAt)) return { error: "O fim precisa ser depois do início." };
  if (!(x.dexFrom >= 1 && x.dexTo >= x.dexFrom && x.dexTo <= 1025)) return { error: "Faixa da Pokédex inválida." };
  const data = {
    title: x.title.trim(), region: x.region.trim() || "Kanto", dexFrom: x.dexFrom, dexTo: x.dexTo, startsAt, endsAt, public: x.public,
    prizesJson: JSON.stringify(x.prizes.filter((p) => p.text.trim())), medalsJson: JSON.stringify(x.medals.filter((m) => m.pct > 0 && m.pct <= 100)),
  };
  const e = x.id
    ? await db.dexEvent.update({ where: { id: x.id }, data })
    : await db.dexEvent.create({ data: { ...data, slug: `${data.region.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}` } });
  await logActivity("points_config", `Pokédex: evento “${e.title}” salvo${e.public ? " (público)" : " (modo teste)"}`);
  done();
  return { ok: "✔ Evento salvo", id: e.id };
}

export async function recomputeAction(id: string) {
  await requireAdmin();
  const r = await recomputeEvent(id);
  done();
  return { ok: `✔ Recalculado: ${r.added} Pokémon novos marcados, ${r.medals} medalha(s) entregue(s).` };
}

/** Ensina o site: “esse nome de carta é tal Pokémon” (nºs da Pokédex separados por vírgula; 0 = não é Pokémon). */
export async function saveAliasAction(name: string, dexText: string) {
  await requireAdmin();
  const dex = dexText.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 1025);
  const row = await db.setting.findUnique({ where: { key: "dexAliases" } });
  const map = JSON.parse(row?.value || "{}") as Record<string, number[]>;
  map[normalizeCardName(name)] = dex.filter((n) => n > 0);
  await db.setting.upsert({ where: { key: "dexAliases" }, create: { key: "dexAliases", value: JSON.stringify(map) }, update: { value: JSON.stringify(map) } });
  done();
  return { ok: true };
}

export async function addExternalAction(input: { phone: string; name: string; source: string; cards: string; date: string }) {
  await requireAdmin();
  const phone = input.phone.replace(/\D/g, "");
  if (phone.length < 10) return { error: "WhatsApp inválido (DDD + número)." };
  const cards = input.cards.split(/\r?\n/).map((c) => c.trim()).filter(Boolean);
  if (!cards.length) return { error: "Informe as cartas (uma por linha)." };
  const at = input.date ? brt(input.date, "12:00") : new Date();
  await addExternalPurchase({ phone, name: input.name, source: ["LEILOMANIA", "CARTINHA", "OUTRO"].includes(input.source) ? input.source : "OUTRO", cards, at });
  await logActivity("points_launch", `Pokédex: compra de fora (${input.source}) de ${phone}: ${cards.length} carta(s)`);
  done();
  return { ok: `✔ ${cards.length} carta(s) lançada(s). Clique em “Recalcular” para atualizar o ranking agora (ou espere até 5 min).` };
}

export async function deliverPrizesAction(id: string) {
  await requireAdmin();
  await recomputeEvent(id);
  const r = await deliverPrizes(id);
  await logActivity("points_launch", `Pokédex: prêmios entregues (${id.slice(-6)})`);
  done();
  return r;
}
