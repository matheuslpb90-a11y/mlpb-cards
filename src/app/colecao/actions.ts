"use server";

import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { mypByCode, mypSearch, type MypCard } from "@/lib/myp";
import { dexFromName, pokemonName } from "@/lib/pokedex/match";
import { fillMissingImages, findCardByNumber, searchCardsByName, searchCardsByNumber, type FoundCard } from "@/lib/tcgdex-sets";

type CardRef = { setId: string; cardId: string; number: string; name: string; image: string };

/** Atualiza uma carta da coleção do cliente: quantidade que tem e/ou se está na lista de desejos. */
export async function setCollectionAction(card: CardRef, qty: number, wish: boolean) {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre na sua conta para salvar a coleção." };
  if (!/^[\w.-]{1,40}$/.test(card.setId) || !/^[\w.-]{1,60}$/.test(card.cardId)) return { error: "Carta inválida." };
  const q = Math.max(0, Math.min(999, Math.round(Number(qty) || 0)));
  if (q === 0 && !wish) {
    await db.collectionEntry.deleteMany({ where: { userId: user.id, cardId: card.cardId } });
    return { ok: true };
  }
  const data = { qty: q, wish, number: card.number.slice(0, 20), name: card.name.slice(0, 80), image: card.image.slice(0, 300), setId: card.setId };
  await db.collectionEntry.upsert({
    where: { userId_cardId: { userId: user.id, cardId: card.cardId } },
    create: { userId: user.id, cardId: card.cardId, ...data },
    update: data,
  });
  return { ok: true };
}

/** Marca todas as cartas de uma lista como "tenho 1" (ex.: "marcar todas"). */
export async function setManyAction(cards: CardRef[], have: boolean) {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre na sua conta para salvar a coleção." };
  const list = cards.filter((c) => /^[\w.-]{1,60}$/.test(c.cardId)).slice(0, 500);
  if (!have) {
    await db.collectionEntry.deleteMany({ where: { userId: user.id, cardId: { in: list.map((c) => c.cardId) }, wish: false } });
    await db.collectionEntry.updateMany({ where: { userId: user.id, cardId: { in: list.map((c) => c.cardId) } }, data: { qty: 0 } });
    return { ok: true };
  }
  await db.$transaction(
    list.map((c) =>
      db.collectionEntry.upsert({
        where: { userId_cardId: { userId: user.id, cardId: c.cardId } },
        create: { userId: user.id, cardId: c.cardId, setId: c.setId, number: c.number, name: c.name, image: c.image, qty: 1 },
        update: { qty: { increment: 0 } },
      }),
    ),
  );
  await db.collectionEntry.updateMany({ where: { userId: user.id, cardId: { in: list.map((c) => c.cardId) }, qty: 0 }, data: { qty: 1 } });
  return { ok: true };
}


/** Busca carta para cadastrar na Pokédex: por coleção + número, ou por nome. */
export async function findCardsAction(q: { setId?: string; number?: string; name?: string }): Promise<{ cards?: FoundCard[]; error?: string }> {
  try {
    if (q.setId && q.number) {
      if (!/^[\w.-]{1,40}$/.test(q.setId)) return { error: "Coleção inválida." };
      const c = await findCardByNumber(q.setId, q.number.slice(0, 20));
      return c ? { cards: await fillMissingImages([c], 1) } : { error: `Não achei a carta nº ${q.number} nessa coleção.` };
    }
    if (q.number) {
      const cards = await fillMissingImages(await searchCardsByNumber(q.number.slice(0, 20)), 10);
      // sigla que a TCGdex não conhece (chinesas, japonesas novas…): a carta exata vem da MYP, na frente
      if (cards.length > 2 || !cards.some((c) => c.image)) cards.unshift(...(await mypByPrinted(q.number.slice(0, 20))));
      return cards.length ? { cards } : { error: `Nenhuma carta com o nº ${q.number}. Confira o número (ex.: 025/165).` };
    }
    if (q.name) {
      const cards = await searchCardsByName(q.name);
      return cards.length ? { cards } : { error: "Nenhuma carta com esse nome." };
    }
    return { error: "Escolha a coleção e o número, ou digite o nome." };
  } catch {
    return { error: "Não consegui buscar agora. Tente de novo em instantes." };
  }
}

/** Soma (+1) ou tira (-1) uma unidade da carta na coleção. Devolve a quantidade nova. */
export async function bumpCardAction(card: CardRef, delta: 1 | -1): Promise<{ qty?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre na sua conta para salvar sua Pokédex." };
  if (!/^[\w.-]{1,40}$/.test(card.setId) || !/^[\w.-]{1,60}$/.test(card.cardId)) return { error: "Carta inválida." };
  const cur = await db.collectionEntry.findUnique({ where: { userId_cardId: { userId: user.id, cardId: card.cardId } } });
  const qty = Math.max(0, Math.min(999, (cur?.qty ?? 0) + delta));
  if (!cur && qty === 0) return { qty: 0 };
  if (qty === 0 && !cur?.wish) {
    await db.collectionEntry.deleteMany({ where: { userId: user.id, cardId: card.cardId } });
    return { qty: 0 };
  }
  const data = { qty, number: card.number.slice(0, 20), name: card.name.slice(0, 80), image: card.image.slice(0, 300), setId: card.setId };
  await db.collectionEntry.upsert({
    where: { userId_cardId: { userId: user.id, cardId: card.cardId } },
    create: { userId: user.id, cardId: card.cardId, ...data },
    update: data,
  });
  return { qty };
}


const numKey = (n: string) => (n.split("/")[0].match(/(\d+)/)?.[1] ?? n).replace(/^0+/, "").toUpperCase();
const slug = (v: string) => v.toUpperCase().replace(/\//g, "_").replace(/[^\w.]/g, "").slice(0, 24);

/** Cartas da MYP Cards pelo nome do Pokémon (inclui impressões asiáticas). Só nome, coleção, número e foto. */
async function mypCards(name: string): Promise<FoundCard[]> {
  const list = await mypSearch(name).catch(() => []);
  return list.map(mypToFound);
}
function mypToFound(c: MypCard) {
  const ed = c.editionCode || c.code.split("_")[1] || "MYP";
  const dex = dexFromName(c.nameEn || c.name)[0];
  // a MYP não deixa mostrar as fotos dela fora do site: usamos a arte oficial do Pokémon
  return { cardId: `myp-${c.id}`, setId: `myp-${slug(ed)}`, number: c.number, name: dex ? pokemonName(dex) + (c.nameEn && c.nameEn !== pokemonName(dex) ? ` (${c.nameEn})` : "") : c.nameEn || c.name, image: dex ? artworkUrl(dex) : "", edition: c.setName || ed.toUpperCase() } as FoundCard & { edition: string };
}

/** Sigla + número impressos na carta (ex.: "CSV10C 280/222") → a carta na MYP, que tem coleções que a TCGdex não tem (chinesas etc.). */
async function mypByPrinted(typed: string): Promise<(FoundCard & { edition: string })[]> {
  const t = typed.replace(/\b(PT|EN|ES|FR|DE|IT|BR)\b/gi, " ").trim().replace(/\s+/g, " ");
  // "CSV10C 226/222", "151C 187/151", ou colado: "csv10c226/222", "mez020/019" (a sigla termina em letra)
  const m = t.match(/^((?=[a-z0-9]*[a-z])[a-z0-9]{2,8})[\s-]+(\d{1,4})(?:\s*\/\s*(\d{1,4}))?$/i) ?? t.match(/^([a-z0-9]{0,6}[a-z])(\d{1,4})(?:\s*\/\s*(\d{1,4}))?$/i);
  if (!m) return [];
  const [, code, n, tot] = m;
  const p3 = (x: string) => x.replace(/^0+(?=\d)/, "").padStart(3, "0");
  const tries = [...new Set(tot ? [`${p3(n)}/${p3(tot)}`, `${n}/${tot}`] : [p3(n), n])];
  for (const x of tries) {
    const c = await mypByCode(`pokemon_${code.toLowerCase()}_${x}`);
    if (!c) continue;
    const f = mypToFound(c);
    if (f.image) return [f];
  }
  return [];
}

/** Busca na MYP pelo nome (aba "Nome"). */
export async function mypNameAction(name: string): Promise<{ cards: (FoundCard & { edition?: string })[] }> {
  const q = name.trim().slice(0, 40);
  if (q.length < 2) return { cards: [] };
  return { cards: (await mypCards(q)).slice(0, 60) };
}

/** Cadastro manual: tenta achar a carta na MYP (Pokémon + sigla + número) para usar a foto real. */
export async function mypMatchAction(q: { dex: number; set: string; number: string }): Promise<{ card?: FoundCard & { edition?: string } }> {
  if (!Number.isInteger(q.dex) || q.dex < 1 || q.dex > 1025) return {};
  const cards = (await mypCards(pokemonName(q.dex))) as (FoundCard & { edition?: string })[];
  const n = numKey(q.number);
  const set = slug(q.set).toLowerCase();
  const same = cards.filter((c) => numKey(c.number) === n);
  const best = same.find((c) => set && c.setId.toLowerCase().includes(set)) ?? (same.length === 1 ? same[0] : undefined);
  return best ? { card: best } : {};
}

export type Pick = { dex: number; cardId: string; setId: string; number: string; name: string; image: string };

/** Escolhe (ou tira, com card = null) a carta que representa um Pokémon na Minha Pokédex. */
export async function setDexPickAction(dex: number, card: CardRef | null): Promise<{ ok?: true; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre na sua conta para salvar sua Pokédex." };
  if (!Number.isInteger(dex) || dex < 1 || dex > 1025) return { error: "Pokémon inválido." };
  if (!card) {
    await db.dexPick.deleteMany({ where: { userId: user.id, dex } });
    return { ok: true };
  }
  if (!/^[\w.-]{1,60}$/.test(card.cardId)) return { error: "Carta inválida." };
  const data = { cardId: card.cardId, setId: card.setId.slice(0, 40), number: card.number.slice(0, 20), name: card.name.slice(0, 80), image: card.image.slice(0, 300) };
  await db.dexPick.upsert({ where: { userId_dex: { userId: user.id, dex } }, create: { userId: user.id, dex, ...data }, update: data });
  return { ok: true };
}

/** Preenche os Pokémon ainda vazios da Pokédex com cartas da coleção (uma por Pokémon). */
export async function fillDexFromCollectionAction(): Promise<{ picks?: Pick[]; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre na sua conta." };
  const { aliases } = await import("@/lib/pokedex");
  const al = await aliases().catch(() => ({}));
  const [entries, picks] = await Promise.all([
    db.collectionEntry.findMany({ where: { userId: user.id, qty: { gt: 0 } }, orderBy: { updatedAt: "desc" } }),
    db.dexPick.findMany({ where: { userId: user.id }, select: { dex: true } }),
  ]);
  const taken = new Set(picks.map((p) => p.dex));
  const add: Pick[] = [];
  for (const e of entries)
    for (const d of dexFromName(e.name, al))
      if (d >= 1 && d <= 1025 && !taken.has(d)) {
        taken.add(d);
        add.push({ dex: d, cardId: e.cardId, setId: e.setId, number: e.number, name: e.name, image: e.image });
      }
  if (add.length) await db.dexPick.createMany({ data: add.map((p) => ({ userId: user.id, ...p })), skipDuplicates: true });
  return { picks: add };
}

function artworkUrl(dex: number) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dex}.png`;
}
