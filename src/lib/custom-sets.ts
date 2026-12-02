import "server-only";
import { db } from "./db";
import type { TcgSet, TcgSetCard } from "./tcgdex-sets";

// Coleções cadastradas à mão no painel (ex.: exclusivas da China). Usam o id "custom-<id>" para
// conviver com as coleções da TCGdex no "Cadastrar coleção".
export const isCustomSetId = (id: string) => id.startsWith("custom-");

export async function listCustomSets(): Promise<TcgSet[]> {
  const sets = await db.customSet.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { cards: true } } } });
  return sets.map((s) => ({
    id: `custom-${s.id}`, nameEn: s.name, namePt: s.name, logo: "", total: s._count.cards, official: s._count.cards, releaseDate: "", code: s.code,
  }));
}

export async function getCustomSet(id: string) {
  const s = await db.customSet.findUnique({ where: { id: id.replace(/^custom-/, "") }, include: { cards: { orderBy: [{ position: "asc" }, { number: "asc" }] } } });
  if (!s) throw new Error("Coleção personalizada não encontrada.");
  const cards: TcgSetCard[] = s.cards.map((c) => ({
    tcgdexId: `custom-${c.id}`, localId: c.number, number: c.number, name: c.name, namePt: "", image: c.imageUrl, imageLarge: c.imageUrl,
  }));
  return { id: `custom-${s.id}`, nameEn: s.name, namePt: s.name, serie: "Coleção personalizada", releaseDate: "", logo: "", total: cards.length, official: cards.length, cards, language: s.language };
}
