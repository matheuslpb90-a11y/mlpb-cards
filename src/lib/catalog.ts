// Listas fixas usadas no catálogo, filtros e painel.

export const KINDS = [
  { value: "CARTA", label: "Cartas avulsas", slug: "cartas" },
  { value: "PRODUTO", label: "Selados", slug: "selados" },
] as const;

export const CONDITIONS = [
  { value: "M", label: "M — Mint (perfeita)" },
  { value: "NM", label: "NM — Near Mint (praticamente nova)" },
  { value: "SP", label: "SP — Slightly Played (pouco usada)" },
  { value: "MP", label: "MP — Moderately Played (usada)" },
  { value: "HP", label: "HP — Heavily Played (muito usada)" },
  { value: "DMG", label: "DMG — Damaged (danificada)" },
] as const;

export const LANGUAGES = [
  { value: "Chinês", flag: "🇨🇳", short: "CH" },
  { value: "Inglês", flag: "🇺🇸", short: "ENG" },
  { value: "Japonês", flag: "🇯🇵", short: "JP" },
  { value: "Português", flag: "🇧🇷", short: "PT-BR" },
] as const;

export const FINISHES = ["Normal", "Foil", "Reverse Foil", "Pokéball", "Master Ball", "Promo"] as const;

export const PRODUCT_CATEGORIES = [
  "Booster",
  "Box / Coleção",
  "Elite Trainer Box (ETB)",
  "Deck",
  "Lata",
  "Blister",
  "Acessórios",
  "Outros",
] as const;

export function kindFromSlug(slug?: string) {
  return KINDS.find((k) => k.slug === slug)?.value;
}

export function conditionShort(value: string) {
  return value === "D" ? "DMG" : value;
}

export function languageFlag(lang: string) {
  return LANGUAGES.find((l) => l.value === lang)?.flag ?? "";
}

/** Número da carta para comparar ("001/217", "1/217" e "1" são a mesma carta). */
export const numKey = (n: string) => {
  const head = (n.split("/")[0] ?? "").trim().toLowerCase().replace(/[\s#.-]/g, "");
  // "ASC 001", "#001" e "001" são o mesmo número (sigla da coleção com 3-4 letras é ignorada);
  // prefixos de subcoleção com 2 letras (GG57, TG12, RC5, SV001) e promos (SVP053, SWSH039) continuam fazendo parte do número
  const m = head.match(/^([a-z]{3,4})(\d+)$/);
  const core = m && !/^(svp|swsh|sm|xy|bw|hgss|dp|np|pop)/.test(head) ? m[2] : head;
  const p = core.match(/^([a-z]*)0*(\d+)$/);
  return p ? `${p[1]}${p[2]}` : core.replace(/^0+(?=\w)/, "");
};

/** Total da coleção depois da "/" (ex.: "057/159" → "159", "GG57/GG70" → "gg70"); vazio se não tiver. */
export const numTotal = (n: string) => {
  const t = (n.split("/")[1] ?? "").trim().toLowerCase().replace(/[\s#.-]/g, "");
  const p = t.match(/^([a-z]*)0*(\d+)$/);
  return p ? `${p[1]}${p[2]}` : t;
};

/** Mesmo número de carta: parte antes da "/" igual e, se os dois tiverem total, o total também. */
export const sameNumber = (a: string, b: string) => {
  if (numKey(a) !== numKey(b)) return false;
  const ta = numTotal(a), tb = numTotal(b);
  return !ta || !tb || ta === tb || ta.replace(/^[a-z]+/, "") === tb.replace(/^[a-z]+/, "");
};

/**
 * Cada versão de uma carta é um item de estoque separado: mesma carta (coleção + número)
 * em idioma, tipo (Normal, Foil, Reverse…) e estado diferentes = estoques diferentes.
 */
export const variantKey = (v: { number: string; language: string; finish: string; condition: string }) =>
  [numKey(v.number), v.language, v.finish, v.condition].join("|");
