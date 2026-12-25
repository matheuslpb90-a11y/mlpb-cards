import "server-only";
import { codeForSet } from "./set-codes";
import { pokemonName, dexFromName } from "./pokedex/match";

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
async function searchCardsByNameEn(name: string): Promise<FoundCard[]> {
  const q = name.trim().slice(0, 40);
  if (q.length < 2) return [];
  const [list, sets] = await Promise.all([
    get<{ id: string; localId: string; name: string; image?: string }[]>(`/en/cards?name=${encodeURIComponent(q)}`, 3600),
    listSets().catch(() => [] as TcgSet[]),
  ]);
  const order = new Map(sets.map((x, i) => [x.id, i])); // mais novas primeiro
  const official = new Map(sets.map((x) => [x.id, x.official]));
  return list
    .sort((a, b) => (order.get(setOf(a.id)) ?? 1e6) - (order.get(setOf(b.id)) ?? 1e6))
    .slice(0, 120)
    .map((c) => ({ ...c, localId: /^\d+$/.test(c.localId) && official.get(setOf(c.id)) ? `${c.localId.padStart(Math.max(3, String(official.get(setOf(c.id))).length), "0")}/${String(official.get(setOf(c.id))).padStart(3, "0")}` : c.localId }))
    .map((c) => ({ cardId: c.id, setId: setOf(c.id), number: c.localId, name: c.name, image: c.image ? `${c.image}/low.webp` : "" }));
}

/** Uma carta pela coleção e pelo número impresso ("25", "025/165", "TG05"). */
async function findCardByNumberEn(setId: string, typed: string): Promise<FoundCard | null> {
  const n = typed.split("/")[0].trim().toUpperCase();
  if (!n) return null;
  const s = await getSet(setId);
  const num = /^\d+$/.test(n) ? Number(n) : NaN;
  const c = s.cards.find((x) => (Number.isFinite(num) && /^\d+$/.test(x.localId) ? Number(x.localId) === num : x.localId.toUpperCase() === n));
  return c ? { cardId: c.tcgdexId, setId: s.id, number: c.number, name: c.name, image: c.image } : null;
}

/** Cartas de todas as coleções pelo número impresso: "25" (todas com nº 25) ou "025/165" (só coleções de 165 cartas). */
async function searchCardsByNumberEn(typed: string): Promise<FoundCard[]> {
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

// ---- Coleções asiáticas (numeração própria): japonês, coreano, chinês, indonésio e tailandês ----
// Português, espanhol, francês, alemão e italiano usam as mesmas coleções e números do inglês.
export const ASIAN = ["ja", "ko", "zh-tw", "zh-cn", "id", "th"] as const;
type Lang = (typeof ASIAN)[number];
const FLAG: Record<Lang, string> = { ja: "🇯🇵", ko: "🇰🇷", "zh-tw": "🇹🇼", "zh-cn": "🇨🇳", id: "🇮🇩", th: "🇹🇭" };
type Brief = { id: string; localId: string; name: string; image?: string };

/** "ja-SV2P" → { lang: "ja", raw: "SV2P" } */
function splitLang(id: string): { lang: Lang; raw: string } | null {
  const lang = [...ASIAN].sort((a, b) => b.length - a.length).find((l) => id.startsWith(`${l}-`));
  return lang ? { lang, raw: id.slice(lang.length + 1) } : null;
}

export type AsianSet = { id: string; name: string; code: string; official: number; lang: Lang };
export async function listAsianSets(): Promise<AsianSet[]> {
  const all = await Promise.all(
    ASIAN.map((l) =>
      get<RawSet[]>(`/${l}/sets`)
        .then((list) => list.map((x) => ({ id: `${l}-${x.id}`, name: `${FLAG[l]} ${x.name}`, code: x.id, official: x.cardCount?.official ?? 0, lang: l })).reverse())
        .catch(() => [] as AsianSet[]),
    ),
  );
  return all.flat();
}

const fmtNum = (localId: string, official: number) => {
  const w = Math.max(3, String(official).length);
  return official && /^\d+$/.test(localId) ? `${localId.padStart(w, "0")}/${String(official).padStart(w, "0")}` : localId;
};
/** Nome guardado: "Gothorita (ゴチミル)" — assim a Pokédex reconhece o Pokémon em qualquer idioma. */
const asianName = (local: string, dex?: number) => (!dex ? local : pokemonName(dex).toLowerCase() === local.toLowerCase() ? pokemonName(dex) : `${pokemonName(dex)} (${local})`);

async function asianCard(lang: Lang, c: Brief, official: number, dex?: number): Promise<FoundCard> {
  let d = dex;
  if (!d) d = (await get<{ dexId?: number[] }>(`/${lang}/cards/${encodeURIComponent(c.id)}`).catch(() => ({ dexId: undefined }))).dexId?.[0];
  return { cardId: `${lang}-${c.id}`, setId: `${lang}-${setOf(c.id)}`, number: fmtNum(c.localId, official), name: asianName(c.name, d), image: c.image ? `${c.image}/low.webp` : "" };
}

const sameNumber = (localId: string, n: string) => {
  const num = /^\d+$/.test(n) ? Number(n) : NaN;
  return Number.isFinite(num) && /^\d+$/.test(localId) ? Number(localId) === num : localId.toUpperCase() === n;
};

/** Sigla + número digitados juntos: "SVP 123", "SVP123", "SVP PT 123", "M4 094/083". */
export async function searchCardsByNumber(typed: string): Promise<FoundCard[]> {
  const t = typed.trim().replace(/\b(PT|EN|ES|FR|DE|IT|BR)\b/gi, " ").replace(/\s+/g, " ").trim();
  const m = t.match(/^([A-Za-z][A-Za-z0-9.]*)[\s-]+([A-Za-z]{0,4}\d+[A-Za-z]?(?:\/\d+)?)$/) ?? t.match(/^([A-Za-z]{2,6})(\d+(?:\/\d+)?)$/);
  if (m) {
    const code = m[1].toUpperCase();
    const [en, asian] = await Promise.all([listSets().catch(() => [] as TcgSet[]), listAsianSets().catch(() => [] as AsianSet[])]);
    const ids = [
      ...en.filter((x) => x.id.toUpperCase() === code || x.code === code).map((x) => x.id),
      ...asian.filter((x) => x.code.toUpperCase() === code).map((x) => x.id),
    ];
    if (ids.length) {
      const found = (await Promise.all(ids.slice(0, 8).map((id) => findCardByNumber(id, m[2]).catch(() => null)))).filter(Boolean) as FoundCard[];
      if (found.length) return found;
    }
    return searchCardsByNumberAll(/\s|-/.test(t) ? m[2] : t); // "TG05" sem coleção: o número é "TG05" inteiro
  }
  return searchCardsByNumberAll(t);
}

async function searchCardsByNumberAll(typed: string): Promise<FoundCard[]> {
  const [rawN, rawTotal] = typed.split("/").map((x) => x.trim().toUpperCase());
  if (!rawN || !/^[A-Z0-9-]{1,10}$/.test(rawN)) return [];
  const total = rawTotal && /^\d+$/.test(rawTotal) ? Number(rawTotal) : 0;
  const [en, sets, ...asian] = await Promise.all([
    searchCardsByNumberEn(typed).catch(() => [] as FoundCard[]),
    listAsianSets(),
    ...ASIAN.map((l) => get<Brief[]>(`/${l}/cards?localId=${encodeURIComponent(rawN)}`).catch(() => [] as Brief[])),
  ]);
  const official = new Map(sets.map((x) => [x.id, x.official]));
  const order = new Map(sets.map((x, i) => [x.id, i]));
  const hits = ASIAN.flatMap((l, i) =>
    asian[i]
      .filter((c) => sameNumber(c.localId, rawN))
      .map((c) => ({ l, c, setId: `${l}-${setOf(c.id)}` }))
      .filter((h) => !total || official.get(h.setId) === total),
  ).sort((a, b) => (order.get(a.setId) ?? 1e6) - (order.get(b.setId) ?? 1e6));
  const asianCards = await Promise.all(hits.slice(0, total ? 30 : 20).map((h) => asianCard(h.l, h.c, official.get(h.setId) ?? 0)));
  return fillMissingImages(total ? [...asianCards, ...en].slice(0, 60) : [...en.slice(0, 40), ...asianCards]);
}

export async function searchCardsByName(name: string): Promise<FoundCard[]> {
  const dex = dexFromName(name).slice(0, 2);
  const [en, sets, ...asian] = await Promise.all([
    searchCardsByNameEn(name).catch(() => [] as FoundCard[]),
    dex.length ? listAsianSets() : Promise.resolve([] as AsianSet[]),
    ...ASIAN.flatMap((l) => dex.map((d) => get<Brief[]>(`/${l}/cards?dexId=eq:${d}`).then((list) => list.map((c) => ({ l, c, d }))).catch(() => []))),
  ]);
  const official = new Map(sets.map((x) => [x.id, x.official]));
  const aOrder = new Map(sets.map((x, i) => [x.id, i]));
  const asianCards = await Promise.all(asian.flat().sort((x, y) => (aOrder.get(`${x.l}-${setOf(x.c.id)}`) ?? 1e6) - (aOrder.get(`${y.l}-${setOf(y.c.id)}`) ?? 1e6)).slice(0, 60).map(({ l, c, d }) => asianCard(l, c, official.get(`${l}-${setOf(c.id)}`) ?? 0, d)));
  return [...(await fillMissingImages(en.slice(0, 120), 20)), ...(await fillMissingImages(asianCards, 24))];
}

export async function findCardByNumber(setId: string, typed: string): Promise<FoundCard | null> {
  const a = splitLang(setId);
  if (!a) return findCardByNumberEn(setId, typed);
  const n = typed.split("/")[0].trim().toUpperCase();
  const s = await get<RawSet & { cards?: Brief[] }>(`/${a.lang}/sets/${encodeURIComponent(a.raw)}`);
  const c = (s.cards ?? []).find((x) => sameNumber(x.localId, n));
  return c ? (await fillMissingImages([await asianCard(a.lang, c, s.cardCount?.official ?? 0)]))[0] : null;
}

// ---- Imagens que faltam na TCGdex (coleções asiáticas novas) ----
const OFFICIAL = "https://www.pokemon-card.com";
type OfficialCard = { cardID: string; cardThumbFile: string; cardNameAltText: string };
const small = (path: string) => `/_next/image?url=${encodeURIComponent(OFFICIAL + path)}&w=384&q=75`;

async function fetchJson<T>(url: string, revalidate: number): Promise<T> {
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; MLPBCards/1.0)" }, next: { revalidate }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return (await r.json()) as T;
}
/** Todas as cartas de uma coleção japonesa no banco oficial (guardado por 7 dias). */
async function officialSet(code: string): Promise<OfficialCard[]> {
  const out: OfficialCard[] = [];
  for (let page = 1; page <= 30; page++) {
    const d = await fetchJson<{ maxPage?: number; cardList?: OfficialCard[] }>(
      `${OFFICIAL}/card-search/resultAPI.php?keyword=&regulation_sidebar_form=all&pg=${encodeURIComponent(code)}&sm_and_keyword=true&page=${page}`,
      604800,
    );
    out.push(...(d.cardList ?? []));
    if (page >= (d.maxPage ?? 1)) break;
  }
  return out;
}
/** Número impresso ("078") na página oficial da carta (guardado por 30 dias). */
async function officialNumber(cardID: string): Promise<string> {
  const r = await fetch(`${OFFICIAL}/card-search/details.php/card/${encodeURIComponent(cardID)}/regu/all`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MLPBCards/1.0)" }, next: { revalidate: 2592000 }, signal: AbortSignal.timeout(15000) });
  const html = r.ok ? await r.text() : "";
  return html.match(/&nbsp;([A-Za-z0-9-]+)&nbsp;\/&nbsp;/)?.[1] ?? "";
}
async function officialImage(code: string, localId: string, jaName: string): Promise<string> {
  const list = await officialSet(code).catch(() => [] as OfficialCard[]);
  const cands = list.filter((c) => c.cardNameAltText.replace(/\s/g, "") === jaName.replace(/\s/g, ""));
  if (cands.length === 1) return small(cands[0].cardThumbFile);
  for (const c of cands.slice(0, 8)) if (sameNumber(await officialNumber(c.cardID).catch(() => ""), localId.toUpperCase())) return small(c.cardThumbFile);
  return "";
}
async function assetExists(url: string) {
  const r = await fetch(url, { method: "HEAD", next: { revalidate: 604800 }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  return Boolean(r?.ok);
}
/** Imagem de uma carta asiática sem foto: arquivo da TCGdex que a API não lista → versão japonesa → banco oficial japonês. */
async function asianImage(lang: Lang, setRaw: string, localId: string): Promise<string> {
  const ja = await get<{ name?: string; image?: string }>(`/ja/cards/${encodeURIComponent(`${setRaw}-${localId}`)}`).catch(() => null);
  if (ja?.image) return `${ja.image}/low.webp`;
  for (const l of lang === "ja" ? (["ja"] as Lang[]) : [lang, "ja" as Lang]) {
    const serie = (await get<{ serie?: { id?: string } }>(`/${l}/sets/${encodeURIComponent(setRaw)}`).catch(() => null))?.serie?.id;
    const url = serie ? `https://assets.tcgdex.net/${l}/${serie}/${setRaw}/${localId}/low.webp` : "";
    if (url && (await assetExists(url))) return url;
  }
  return ja?.name ? officialImage(setRaw, localId, ja.name) : "";
}

/** Preenche a imagem das cartas que vieram sem foto (até `max`). */
export async function fillMissingImages<T extends { cardId: string; image: string; name?: string; number?: string }>(cards: T[], max = 30): Promise<T[]> {
  let n = 0;
  return Promise.all(
    cards.map(async (c) => {
      if (c.image || n >= max) return c;
      const a = splitLang(c.cardId);
      if (!a) {
        if (/^(man|myp)-/.test(c.cardId)) {
          const dex = dexFromName(c.name ?? "")[0];
          return dex ? { ...c, image: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dex}.png` } : c;
        }
        n++;
        const en = await get<{ image?: string; name?: string; set?: { name?: string } }>(`/en/cards/${encodeURIComponent(c.cardId)}`).catch(() => null);
        if (en?.image) return { ...c, image: `${en.image}/low.webp` };
        // mesmo código de coleção na pokemontcg.io (ex.: swsh9tg/TG19, svp/212)
        const set = setOf(c.cardId);
        const num = c.cardId.slice(set.length + 1).replace(/^0+(?=\d)/, "");
        const direct = `https://images.pokemontcg.io/${set}/${num}.png`;
        if (set && num && (await assetExists(direct).catch(() => false))) return { ...c, image: direct };
        const image = await englishImage(en?.name || (c.name ?? "").split(" (")[0], c.number ?? "", en?.set?.name ?? "").catch(() => "");
        return image ? { ...c, image } : c;
      }
      n++;
      const cut = a.raw.lastIndexOf("-");
      const image = await asianImage(a.lang, a.raw.slice(0, cut), a.raw.slice(cut + 1)).catch(() => "");
      return image ? { ...c, image } : c;
    }),
  );
}

const numOnly = (n: string) => (n.split("/")[0].match(/(\d+)/)?.[1] ?? n).replace(/^0+/, "");
/** Carta em inglês sem foto na TCGdex: tenta a pokemontcg.io e depois a MYP Cards (nome + número). */
async function englishImage(name: string, number: string, setName: string): Promise<string> {
  const n = numOnly(number);
  const q = `name:"${name.replace(/"/g, "")}" number:${/^\d+$/.test(n) ? n : number.split("/")[0]}`;
  const r = await fetchJson<{ data?: { set?: { name?: string }; images?: { small?: string } }[] }>(`https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(q)}&select=set,images`, 604800).catch(() => ({ data: [] }));
  const list = (r.data ?? []).filter((x) => x.images?.small);
  const pick = list.find((x) => setName && x.set?.name?.toLowerCase() === setName.toLowerCase()) ?? (list.length === 1 ? list[0] : undefined);
  if (pick?.images?.small) return pick.images.small;
  // sem foto em nenhuma base aberta (a MYP não deixa mostrar as dela): arte oficial do Pokémon
  const dex = dexFromName(name)[0];
  return dex ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dex}.png` : "";
}
