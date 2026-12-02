// Siglas oficiais das coleções (as que aparecem no canto da carta / nos sites: SVI, PAL, MEG…) → nome em inglês.
// Usadas para buscar a coleção pela sigla no painel, no catálogo e em "Minha coleção".
export const SET_CODES: Record<string, string> = {
  // Megaevolução
  MEG: "Mega Evolution", PFL: "Phantasmal Flames", ASC: "Ascended Heroes",
  // Escarlate e Violeta
  SVI: "Scarlet & Violet", PAL: "Paldea Evolved", OBF: "Obsidian Flames", MEW: "151", PAR: "Paradox Rift", PAF: "Paldean Fates",
  TEF: "Temporal Forces", TWM: "Twilight Masquerade", SFA: "Shrouded Fable", SCR: "Stellar Crown", SSP: "Surging Sparks",
  PRE: "Prismatic Evolutions", JTG: "Journey Together", DRI: "Destined Rivals", BLK: "Black Bolt", WHT: "White Flare",
  // Espada e Escudo
  SSH: "Sword & Shield", RCL: "Rebel Clash", DAA: "Darkness Ablaze", CPA: "Champion's Path", VIV: "Vivid Voltage", SHF: "Shining Fates",
  BST: "Battle Styles", CRE: "Chilling Reign", EVS: "Evolving Skies", CEL: "Celebrations", FST: "Fusion Strike", BRS: "Brilliant Stars",
  ASR: "Astral Radiance", PGO: "Pokémon GO", LOR: "Lost Origin", SIT: "Silver Tempest", CRZ: "Crown Zenith",
  // Sol e Lua
  SUM: "Sun & Moon", GRI: "Guardians Rising", BUS: "Burning Shadows", SLG: "Shining Legends", CIN: "Crimson Invasion", UPR: "Ultra Prism",
  FLI: "Forbidden Light", CES: "Celestial Storm", DRM: "Dragon Majesty", LOT: "Lost Thunder", TEU: "Team Up", UNB: "Unbroken Bonds",
  UNM: "Unified Minds", HIF: "Hidden Fates", CEC: "Cosmic Eclipse",
  // XY
  XY: "XY", FLF: "Flashfire", FFI: "Furious Fists", PHF: "Phantom Forces", PRC: "Primal Clash", ROS: "Roaring Skies", AOR: "Ancient Origins",
  BKT: "BREAKthrough", BKP: "BREAKpoint", GEN: "Generations", FCO: "Fates Collide", STS: "Steam Siege", EVO: "Evolutions",
  // Preto e Branco
  BLW: "Black & White", EPO: "Emerging Powers", NVI: "Noble Victories", NXD: "Next Destinies", DEX: "Dark Explorers", DRX: "Dragons Exalted",
  BCR: "Boundaries Crossed", PLS: "Plasma Storm", PLF: "Plasma Freeze", PLB: "Plasma Blast", LTR: "Legendary Treasures",
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const BY_NAME = new Map(Object.entries(SET_CODES).map(([code, name]) => [norm(name), code]));

/** Sigla de uma coleção pelo nome em inglês (ex.: "Crown Zenith" → "CRZ"). */
export const codeForSet = (nameEn: string) => BY_NAME.get(norm(nameEn)) ?? "";

/** Nome em inglês da coleção para uma sigla digitada (ex.: "crz" → "Crown Zenith"); vazio se não for sigla conhecida. */
export const setForCode = (q: string) => SET_CODES[q.trim().toUpperCase()] ?? "";
