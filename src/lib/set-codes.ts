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

// Nomes oficiais em português (para a busca por sigla funcionar mesmo se a base de cartas estiver fora do ar).
export const SET_NAMES_PT: Record<string, string> = {
  MEG: "Megaevolução", PFL: "Fogo Fantasmagórico", ASC: "Heróis Excelsos",
  SVI: "Escarlate e Violeta", PAL: "Evoluções em Paldea", OBF: "Obsidiana em Chamas", MEW: "151", PAR: "Fenda Paradoxal",
  PAF: "Destinos de Paldea", TEF: "Forças Temporais", TWM: "Máscaras do Crepúsculo", SFA: "Fábula Sombria", SCR: "Coroa Estelar",
  SSP: "Fagulhas Impetuosas", PRE: "Evoluções Prismáticas", JTG: "Aventuras Juntos", DRI: "Rivais Predestinados", BLK: "Raio Preto", WHT: "Chama Branca",
  SSH: "Espada e Escudo", RCL: "Rixa Rebelde", DAA: "Escuridão Incandescente", CPA: "Caminho do Campeão", VIV: "Voltagem Vívida",
  SHF: "Destinos Brilhantes", BST: "Estilos de Batalha", CRE: "Reinado Arrepiante", EVS: "Céus em Evolução", CEL: "Celebrações",
  FST: "Golpe Fusão", BRS: "Astros Cintilantes", ASR: "Estrelas Radiantes", PGO: "Pokémon GO", LOR: "Origem Perdida",
  SIT: "Tempestade Prateada", CRZ: "Realeza Absoluta",
  SUM: "Sol e Lua", GRI: "Guardiões Ascendentes", BUS: "Sombras Ardentes", CIN: "Invasão Carmim", UPR: "Ultraprisma",
  FLI: "Luz Proibida", CES: "Tempestade Celestial", LOT: "Trovões Perdidos", TEU: "União de Aliados", UNB: "Elos Inquebráveis",
  UNM: "Mentes Unidas", HIF: "Destinos Ocultos", CEC: "Eclipse Cósmico",
  FLF: "Flash de Fogo", FFI: "Punhos Furiosos", PHF: "Força Fantasma", EVO: "Evoluções",
};

/** Nome em português para uma sigla digitada (ex.: "crz" → "Realeza Absoluta"). */
export const setPtForCode = (q: string) => SET_NAMES_PT[q.trim().toUpperCase()] ?? "";
