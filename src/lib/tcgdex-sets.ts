import "server-only";
import { codeForSet } from "./set-codes";

// Coleções completas de Pokémon TCG (TCGdex, gratuito): lista de coleções e todas as cartas de uma coleção.
const API = "https://api.tcgdex.net/v2";

export type TcgSet = { id: string; nameEn: string; namePt: string; logo: string; total: number; official: number; releaseDate: string; code: string };
export type TcgSetCard = { tcgdexId: string; localId: string; number: string; name: string; namePt: string; image: string; imageLarge: string };

async function get<T>(path: string, revalidate = 86400): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { Accept: "application/json" }, next: { revalidate }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`TCGdex ${r.status}`);
  return (await r.json()) as T;
}

type RawSet = { id: string; name: string; logo?: string; cardCount?: { total?: number; official?: number } };

/** Todas as coleções, das mais novas para as mais antigas, com o nome em português quando existe. */
export async function listSets(): Promise<TcgSet[]> {
  const [en, pt] = await Promise.all([get<RawSet[]>("/en/sets"), get<RawSet[]>("/pt/sets").catch(() => [] as RawSet[])]);
  const ptName = new Map(pt.map((s) => [s.id, s.name]));
  // a API devolve em ordem de lançamento (antigas primeiro)
  return en
    .map((s) => ({
      id: s.id,
      nameEn: s.name,
      namePt: ptName.get(s.id) ?? "",
      logo: s.logo ? `${s.logo}.webp` : "",
      total: s.cardCount?.total ?? 0,
      official: s.cardCount?.official ?? 0,
      releaseDate: "",
      code: codeForSet(s.name),
    }))
    .reverse();
}

/** Uma coleção com todas as cartas (número no formato 001/217). */
export async function getSet(id: string) {
  // inglês e português ao mesmo tempo (antes era um depois do outro)
  const [s, pt] = await Promise.all([
    get<RawSet & { releaseDate?: string; cards?: { id: string; localId: string; name: string; image?: string }[]; serie?: { name: string } }>(`/en/sets/${encodeURIComponent(id)}`),
    get<{ name?: string; cards?: { id: string; name: string }[] }>(`/pt/sets/${encodeURIComponent(id)}`).catch(() => ({ name: "", cards: [] as { id: string; name: string }[] })),
  ]);
  const ptCard = new Map((pt.cards ?? []).map((c) => [c.id, c.name]));
  const official = s.cardCount?.official ?? 0;
  const pad = String(official || 0).length;
  const cards: TcgSetCard[] = (s.cards ?? []).map((c) => {
    const n = /^\d+$/.test(c.localId) ? c.localId.padStart(Math.max(3, pad), "0") : c.localId;
    return {
      tcgdexId: c.id,
      localId: c.localId,
      number: official && /^\d+$/.test(c.localId) ? `${n}/${String(official).padStart(Math.max(3, pad), "0")}` : c.localId,
      name: c.name,
      namePt: ptCard.get(c.id) ?? "",
      image: c.image ? `${c.image}/low.webp` : "",
      imageLarge: c.image ? `${c.image}/high.webp` : "",
    };
  });
  return {
    id: s.id,
    nameEn: s.name,
    namePt: pt.name ?? "",
    serie: s.serie?.name ?? "",
    releaseDate: s.releaseDate ?? "",
    logo: s.logo ? `${s.logo}.webp` : "",
    total: s.cardCount?.total ?? cards.length,
    official,
    cards,
  };
}

/** Raridade de uma carta (buscada só na hora de salvar, para as cartas escolhidas). */
export async function cardRarity(tcgdexId: string, lang: "pt" | "en" = "pt") {
  const c = await get<{ rarity?: string }>(`/${lang}/cards/${encodeURIComponent(tcgdexId)}`).catch(() => null);
  if (c?.rarity) return c.rarity;
  if (lang === "pt") return cardRarity(tcgdexId, "en");
  return "";
}

export type FoundCard = { cardId: string; setId: string; number: string; name: string; image: string };
const setOf = (cardId: string) => cardId.slice(0, cardId.lastIndexOf("-"));

/** Cartas de todas as coleções pelo nome (ex.: "charizard"), até 60. */
export async function searchCardsByName(name: string): Promise<FoundCard[]> {
  const q = name.trim().slice(0, 40);
  if (q.length < 2) return [];
  const list = await get<{ id: string; localId: string; name: string; image?: string }[]>(
    `/en/cards?name=${encodeURIComponent(q)}&pagination:page=1&pagination:itemsPerPage=60`,
    3600,
  );
  return list.map((c) => ({ cardId: c.id, setId: setOf(c.id), number: c.localId, name: c.name, image: c.image ? `${c.image}/low.webp` : "" }));
}

/** Uma carta pela coleção e pelo número impresso ("25", "025/165", "TG05"). */
export async function findCardByNumber(setId: string, typed: string): Promise<FoundCard | null> {
  const n = typed.split("/")[0].trim().toUpperCase();
  if (!n) return null;
  const s = await getSet(setId);
  const num = /^\d+$/.test(n) ? Number(n) : NaN;
  const c = s.cards.find((x) => (Number.isFinite(num) && /^\d+$/.test(x.localId) ? Number(x.localId) === num : x.localId.toUpperCase() === n));
  return c ? { cardId: c.tcgdexId, setId: s.id, number: c.number, name: c.name, image: c.image } : null;
}

/** Cartas de todas as coleções pelo número impresso: "25" (todas com nº 25) ou "025/165" (só coleções de 165 cartas). */
export async function searchCardsByNumber(typed: string): Promise<FoundCard[]> {
  const [rawN, rawTotal] = typed.split("/").map((x) => x.trim().toUpperCase());
  if (!rawN || !/^[A-Z0-9-]{1,10}$/.test(rawN)) return [];
  const total = rawTotal && /^\d+$/.test(rawTotal) ? Number(rawTotal) : 0;
  const num = /^\d+$/.test(rawN) ? Number(rawN) : NaN;
  const [list, sets] = await Promise.all([
    get<{ id: string; localId: string; name: string; image?: string }[]>(`/en/cards?localId=${encodeURIComponent(rawN)}`),
    listSets().catch(() => [] as TcgSet[]),
  ]);
  const order = new Map(sets.map((s, i) => [s.id, i])); // mais novas primeiro
  const official = new Map(sets.map((s) => [s.id, s.official]));
  return list
    .filter((c) => (Number.isFinite(num) && /^\d+$/.test(c.localId) ? Number(c.localId) === num : c.localId.toUpperCase() === rawN))
    .map((c) => ({ c, setId: setOf(c.id) }))
    .filter(({ setId }) => !total || official.get(setId) === total)
    .sort((a, b) => (order.get(a.setId) ?? 1e6) - (order.get(b.setId) ?? 1e6))
    .slice(0, 60)
    .map(({ c, setId }) => {
      const off = official.get(setId) ?? 0;
      const w = Math.max(3, String(off).length);
      const number = off && /^\d+$/.test(c.localId) ? `${c.localId.padStart(w, "0")}/${String(off).padStart(w, "0")}` : c.localId;
      return { cardId: c.id, setId, number, name: c.name, image: c.image ? `${c.image}/low.webp` : "" };
    });
}
