import NAMES from "@/data/pokemon-names.json";

// Descobre qual Pokémon (nº da Pokédex) é uma carta pelo nome: "Charizard ex", "Pikachu de Ash",
// "Team Rocket's Mewtwo", "Mr. Mime", "Nidoran ♂", "Pikachu & Zekrom GX" (carta dupla: conta os dois).

const norm = (s: string) =>
  s
    .replace(/♀/g, " femea ").replace(/♂/g, " macho ")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type Entry = { dex: number; tokens: string[]; len: number };
const ENTRIES: Entry[] = (NAMES as string[]).map((n, i) => {
  const tokens = norm(n).split(" ").filter(Boolean);
  return { dex: i + 1, tokens, len: tokens.join(" ").length };
});
// nomes mais longos primeiro ("mime jr" antes de "mime", "mewtwo" é outra palavra que "mew")
ENTRIES.sort((a, b) => b.len - a.len);

export const pokemonName = (dex: number) => (NAMES as string[])[dex - 1] ?? `#${dex}`;

/** Nºs da Pokédex que aparecem no nome da carta (normalmente 1; cartas duplas/triplas podem ter mais). */
export function dexFromName(cardName: string, aliases: Record<string, number[]> = {}): number[] {
  const n = norm(cardName.split(/\s\(/)[0] ?? cardName); // "Charizard (4/102) Foil" → "charizard"
  if (aliases[n]) return aliases[n];
  const words = n.split(" ").filter(Boolean);
  const used = new Array(words.length).fill(false);
  const found: number[] = [];
  for (const e of ENTRIES) {
    // "nidoran" sozinho: só vale com fêmea/macho ao lado
    for (let i = 0; i + e.tokens.length <= words.length; i++) {
      if (e.tokens.every((t, k) => words[i + k] === t && !used[i + k])) {
        for (let k = 0; k < e.tokens.length; k++) used[i + k] = true;
        if (!found.includes(e.dex)) found.push(e.dex);
      }
    }
  }
  // "Nidoran" sem símbolo: assume a fêmea (nº 29) só se não achou outro
  if (!found.length && words.includes("nidoran")) found.push(29);
  return found;
}

export const normalizeCardName = (s: string) => norm(s.split(/\s\(/)[0] ?? s);
