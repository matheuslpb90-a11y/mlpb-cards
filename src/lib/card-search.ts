import "server-only";
import { MYP_ATTRIBUTION, mypFind, mypPrice, mypSearch, type MypCard } from "@/lib/myp";

// Busca de cartas Pokémon para o painel (somente admin).
// Fontes, em ordem: TCGdex (português, depois inglês) e Pokémon TCG API (inglês).
// GET ?q=nome&num=025      → lista de resultados
// GET ?tcgdex=<id>&lang=en → detalhes de uma carta da TCGdex

export type LookupCard = {
  key: string;
  source: "tcgdex" | "ptcg" | "myp";
  priceCents?: number | null; // valor de mercado no Brasil (MYP Cards)
  priceBasis?: string;
  link?: string;
  tcgdexId?: string;
  lang?: string;
  name: string;
  setName: string;
  number: string;
  rarity: string;
  imageSmall: string;
  imageLarge: string;
  imageAlt?: string; // imagem reserva (se a principal não abrir)
};

export const TCGDEX = "https://api.tcgdex.net/v2";
const PTCG = "https://api.pokemontcg.io/v2/cards";
const TIMEOUT = 9000;

export async function getJson(url: string, revalidate = 0) {
  // tenta 2 vezes (a base às vezes falha por um instante); listas de coleções ficam guardadas por 1 dia
  let last: unknown;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT),
        ...(revalidate ? { next: { revalidate } } : { cache: "no-store" as const }),
        headers: { Accept: "application/json" },
      });
      if (!r.ok) throw new Error(`${r.status} em ${new URL(url).host}`);
      return await r.json();
    } catch (e) {
      last = e;
    }
  }
  const msg = last instanceof Error ? last.message : String(last);
  throw new Error(/fetch failed|certificate|ENOTFOUND|ECONNRE/i.test(msg) ? "a base de cartas TCGdex está fora do ar agora" : msg);
}

export const sameNumber = (a: string, b: string) =>
  a.split("/")[0].replace(/^0+/, "").toLowerCase() === b.split("/")[0].replace(/^0+/, "").toLowerCase();

export async function searchTcgdex(lang: string, q: string, num: string): Promise<LookupCard[]> {
  const data = (await getJson(`${TCGDEX}/${lang}/cards?name=${encodeURIComponent(q)}`)) as {
    id: string; localId: string; name: string; image?: string;
  }[];
  if (!Array.isArray(data)) return [];
  return data
    .filter((c) => c.image && (!num || sameNumber(c.localId, num)))
    .map((c) => ({
      key: `tcgdex-${lang}-${c.id}`,
      source: "tcgdex" as const,
      tcgdexId: c.id,
      lang,
      name: c.name,
      setName: "",
      number: c.localId,
      rarity: "",
      imageSmall: `${c.image}/low.webp`,
      imageLarge: `${c.image}/high.webp`,
    }));
}

export async function searchPtcg(q: string, num: string): Promise<LookupCard[]> {
  const parts = [`name:"${q.replace(/"/g, "")}*"`];
  if (num) parts.push(`number:${num.split("/")[0].replace(/^0+/, "") || "0"}`);
  const data = (await getJson(`${PTCG}?q=${encodeURIComponent(parts.join(" "))}&pageSize=60&orderBy=-set.releaseDate`)) as {
    data?: { id: string; name: string; number: string; rarity?: string; set?: { name?: string; printedTotal?: number }; images?: { small?: string; large?: string } }[];
  };
  return (data.data ?? [])
    .filter((c) => c.images?.small)
    .map((c) => ({
      key: `ptcg-${c.id}`,
      source: "ptcg" as const,
      name: c.name,
      setName: c.set?.name ?? "",
      number: c.set?.printedTotal && /^\d+$/.test(c.number) ? `${c.number}/${c.set.printedTotal}` : c.number,
      rarity: c.rarity ?? "",
      imageSmall: c.images!.small!,
      imageLarge: c.images?.large ?? c.images!.small!,
    }));
}

const CODE_LANGS: Record<string, string[]> = {
  Português: ["pt-br", "pt", "en"],
  Inglês: ["en"],
  Japonês: ["ja", "en"],
  Chinês: ["zh-tw", "zh-cn", "en"],
};

export async function searchByCode(codigo: string, idioma: string): Promise<{ results: LookupCard[]; source?: string; message?: string }> {
  const [numPart, totalPart] = codigo.replace(/\s/g, "").split("/");
  const promo = numPart.match(/^([A-Z-]+?)(\d+)$/); // ex.: SVP053, SWSH020
  const errors: string[] = [];

  for (const lang of CODE_LANGS[idioma] ?? ["en"]) {
    try {
      // todas as coleções do idioma (para casar o total "/083" e prefixos de promo)
      const sets = (await getJson(`${TCGDEX}/${lang}/sets`, 86400)) as { id: string; name: string; cardCount?: { official?: number; total?: number } }[];
      const candidates = new Set<string>();
      if (totalPart) {
        const total = Number(totalPart.replace(/\D/g, ""));
        for (const s of sets) if (s.cardCount?.official === total) candidates.add(s.id);
      }
      const localIds = new Set([numPart, numPart.replace(/^0+/, ""), numPart.padStart(3, "0")]);
      if (promo) {
        localIds.add(promo[2]);
        localIds.add(promo[2].padStart(3, "0"));
        localIds.add(numPart);
      }
      const found: LookupCard[] = [];
      const setList = candidates.size ? [...candidates] : promo ? sets.filter((s) => s.id.toUpperCase().replace(/[^A-Z]/g, "").startsWith(promo[1].replace(/-/g, ""))).map((s) => s.id) : [];
      for (const setId of setList.slice(0, 12)) {
        const set = (await getJson(`${TCGDEX}/${lang}/sets/${encodeURIComponent(setId)}`, 86400)) as {
          name: string; cardCount?: { official?: number }; cards?: { id: string; localId: string; name: string; image?: string }[];
        };
        for (const c of set.cards ?? []) {
          if (!localIds.has(c.localId.toUpperCase()) || !c.image) continue;
          found.push({
            key: `code-${lang}-${c.id}`, source: "tcgdex", tcgdexId: c.id, lang, name: c.name, setName: set.name,
            number: set.cardCount?.official && /^\d+$/.test(c.localId) ? `${c.localId}/${String(set.cardCount.official).padStart(c.localId.length, "0")}` : c.localId,
            rarity: "", imageSmall: `${c.image}/low.webp`, imageLarge: `${c.image}/high.webp`,
          });
        }
      }
      if (found.length) return { results: found, source: `TCGdex (${lang})` };
    } catch (e) {
      errors.push(`${lang}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return {
    results: [],
    message: errors.length
      ? `Não foi possível consultar a base (${errors[0]}). Tente de novo em alguns minutos — enquanto isso, busque pelo NOME da carta (usa a MYP) ou cadastre em “Manual”.`
      : "Nenhuma carta com esse código. Confira ou use “Manual”.",
  };
}

export function mypToLookup(c: MypCard, idioma: string): LookupCard {
  const price = mypPrice(c, idioma);
  return {
    key: `myp-${c.id}`,
    source: "myp",
    name: c.name,
    setName: c.setName,
    number: c.number,
    rarity: "",
    imageSmall: c.imageUrl,
    imageLarge: c.imageUrl,
    imageAlt: c.imageAlt,
    priceCents: price?.cents ?? null,
    priceBasis: price?.basis,
    link: c.link,
  };
}

/** Busca por nome (+ número opcional): MYP (com preço em R$) + TCGdex; sem nada, Pokémon TCG API. */
export async function searchByName(q: string, num: string, idioma: string): Promise<{ results: LookupCard[]; source?: string; attribution?: string; warning?: string; message?: string }> {
  // Idioma escolhido → idiomas da TCGdex. Sempre completamos com o inglês, que tem o acervo mais
  // completo de imagens (cartas sem imagem no idioma escolhido aparecem com a imagem em inglês).
  const LANG_MAP: Record<string, string[]> = {
    Português: ["pt-br", "pt"],
    Inglês: [],
    Japonês: ["ja"],
    Chinês: ["zh-tw", "zh-cn"],
  };
  const langs = [...(LANG_MAP[idioma] ?? []), "en"];

  const errors: string[] = [];
  // MYP Cards (preço do mercado brasileiro) em paralelo com as bases de imagens
  const mypPromise = mypSearch(q).then(
    (list) => list.filter((c) => c.imageUrl && (!num || sameNumber(c.number.replace(/^[A-Za-z-]*/, ""), num) || c.number.toUpperCase().includes(num.toUpperCase()))).map((c) => mypToLookup(c, idioma)),
    (e) => {
      errors.push(`MYP: ${e instanceof Error ? e.message : String(e)}`);
      return [] as LookupCard[];
    },
  ).then((list) => list.sort((a, b) => Number(Boolean(b.priceCents)) - Number(Boolean(a.priceCents)))); // com preço primeiro
  const settled = await Promise.allSettled(langs.map((l) => searchTcgdex(l, q, num)));
  const merged = new Map<string, LookupCard>();
  settled.forEach((r, i) => {
    if (r.status === "rejected") {
      errors.push(`TCGdex ${langs[i]}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
      return;
    }
    for (const c of r.value) if (c.tcgdexId && !merged.has(c.tcgdexId)) merged.set(c.tcgdexId, c);
  });
  const myp = await mypPromise;
  let results = [...myp, ...merged.values()].slice(0, 400);
  let source = `${myp.length ? `MYP Cards (${myp.length}, com preço em R$) + ` : ""}TCGdex (${idioma}${idioma === "Inglês" ? "" : " + inglês"})`;

  if (results.length === 0) {
    try {
      results = await searchPtcg(q, num);
      source = "Pokémon TCG API (inglês)";
    } catch (e) {
      errors.push(`Pokémon TCG API: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (results.length) return ({ results, source, attribution: myp.length ? MYP_ATTRIBUTION : undefined, warning: errors.find((e) => e.startsWith("MYP")) });

  console.error("Busca de carta sem resultados", { q, num, idioma, errors });
  return ({
    results: [],
    message: errors.length > langs.length ? `Não foi possível consultar as bases de cartas (${errors[0]}).` : "Nenhuma carta encontrada com esse nome/número.",
  });
}
