"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { LANGUAGES } from "@/lib/catalog";
import { logActivity } from "@/lib/activity";

const done = () => revalidatePath("/admin/colecao/personalizadas");

export async function createCustomSetAction(name: string, code: string, language: string) {
  await requireAdmin();
  if (!name.trim()) return { error: "Informe o nome da coleção." };
  const lang = LANGUAGES.some((l) => l.value === language) ? language : "Chinês";
  const s = await db.customSet.create({ data: { name: name.trim(), code: code.trim().toUpperCase().slice(0, 10), language: lang } });
  await logActivity("cards_bulk", `Criou a coleção personalizada "${s.name}"`);
  done();
  return { ok: true, id: s.id };
}

export async function updateCustomSetAction(id: string, name: string, code: string, language: string) {
  await requireAdmin();
  if (!name.trim()) return { error: "Informe o nome da coleção." };
  await db.customSet.update({ where: { id }, data: { name: name.trim(), code: code.trim().toUpperCase().slice(0, 10), ...(LANGUAGES.some((l) => l.value === language) ? { language } : {}) } });
  done();
  return { ok: true };
}

export async function deleteCustomSetAction(id: string) {
  await requireAdmin();
  await db.customSet.delete({ where: { id } });
  done();
  return { ok: true };
}

/** Adiciona várias cartas de uma vez: uma por linha, "número nome" (ex.: "1101-07/196 Probopass"). */
export async function addCustomCardsAction(setId: string, text: string) {
  await requireAdmin();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = lines
    .map((l) => {
      const m = l.match(/^(\S+)\s*[-–—;|,\t ]\s*(.+)$/);
      return m ? { number: m[1].trim(), name: m[2].trim() } : null;
    })
    .filter((r): r is { number: string; name: string } => !!r && !!r.name);
  if (!rows.length) return { error: "Nenhuma linha válida. Use uma carta por linha: número e nome (ex.: 1101-07/196 Probopass)." };
  const last = await db.customSetCard.findFirst({ where: { setId }, orderBy: { position: "desc" }, select: { position: true } });
  let pos = (last?.position ?? 0) + 1;
  const existing = new Set((await db.customSetCard.findMany({ where: { setId }, select: { number: true } })).map((c) => c.number.toLowerCase()));
  const fresh = rows.filter((r) => !existing.has(r.number.toLowerCase()));
  await db.customSetCard.createMany({ data: fresh.map((r) => ({ setId, number: r.number, name: r.name, position: pos++ })) });
  done();
  return { ok: `✔ ${fresh.length} carta(s) adicionada(s)${rows.length - fresh.length ? ` · ${rows.length - fresh.length} já existiam` : ""}.` };
}

export async function updateCustomCardAction(id: string, data: { number?: string; name?: string; imageUrl?: string }) {
  await requireAdmin();
  if (data.imageUrl && !/^(https?:\/\/|\/api\/imagens\/)/.test(data.imageUrl)) return { error: "Imagem inválida." };
  await db.customSetCard.update({
    where: { id },
    data: { ...(data.number?.trim() ? { number: data.number.trim() } : {}), ...(data.name?.trim() ? { name: data.name.trim() } : {}), ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl } : {}) },
  });
  done();
  return { ok: true };
}

export async function deleteCustomCardAction(id: string) {
  await requireAdmin();
  await db.customSetCard.delete({ where: { id } });
  done();
  return { ok: true };
}
