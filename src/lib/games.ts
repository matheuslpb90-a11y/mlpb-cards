import "server-only";
import { db } from "./db";
import { log, sendImage, sendText } from "./zapi";
import { whapiTextEx } from "./whapi";
import { phoneKey } from "./phone";
import { siteUrl } from "./orders";
import { formatBRL } from "./money";
import NAMES from "@/data/pokemon-names.json";
import QUIZ from "@/data/pokemon-quiz.json";

// Jogos do grupo: Quem é esse Pokémon?, Adivinhe o preço e Pokébola (com Pokédex).
// O agendador (a cada minuto) abre rodadas em horários aleatórios dentro da janela configurada
// e encerra as que passaram do tempo. Pontos via MLPB Points (respeitando o limite diário de jogos).

export type GameKind = "POKEMON" | "PRECO" | "POKEBOLA" | "ANAGRAMA" | "QUIZ" | "COLECAO";
type Simple = { enabled: boolean; perDay: number; points: number };
export type GamesConfig = {
  enabled: boolean;
  startHour: number;
  endHour: number;
  minGapMinutes: number; // intervalo mínimo entre rodadas
  roundMinutes: number; // tempo para responder
  maxDex: number; // até qual Pokémon sortear (1025 = todos)
  pokemon: { enabled: boolean; perDay: number; points: number };
  preco: { enabled: boolean; perDay: number; points: number };
  pokebola: { enabled: boolean; perDay: number; points: number; shinyPoints: number; shinyChance: number };
  anagrama: Simple;
  quiz: Simple;
  colecao: Simple;
  days: number[]; // dias da semana com jogos (0=dom..6=sáb)
  mode: "aleatorio" | "fixo"; // aleatório: horários sorteados na janela · fixo: nos horários da agenda
  slots: GameSlot[]; // agenda do modo fixo
};
export type GameSlot = { time: string; kind: GameKind | "SURPRESA" };

export const DEFAULT_GAMES: GamesConfig = {
  enabled: false,
  startHour: 10,
  endHour: 22,
  minGapMinutes: 60,
  roundMinutes: 3,
  maxDex: 1025,
  pokemon: { enabled: true, perDay: 3, points: 10 },
  preco: { enabled: true, perDay: 2, points: 15 },
  pokebola: { enabled: true, perDay: 3, points: 5, shinyPoints: 50, shinyChance: 5 },
  anagrama: { enabled: true, perDay: 2, points: 10 },
  quiz: { enabled: true, perDay: 2, points: 10 },
  colecao: { enabled: true, perDay: 1, points: 15 },
  days: [0, 1, 2, 3, 4, 5, 6],
  mode: "aleatorio",
  slots: [
    { time: "12:00", kind: "POKEBOLA" },
    { time: "19:00", kind: "POKEMON" },
    { time: "21:00", kind: "PRECO" },
  ],
};

export async function getGamesConfig(): Promise<GamesConfig> {
  const s = await db.setting.findUnique({ where: { key: "gamesConfig" } });
  try {
    const c = JSON.parse(s?.value ?? "{}") as Partial<GamesConfig>;
    // Agenda inicial combinada com a loja (aplicada uma vez, enquanto a agenda nunca foi salva):
    // jogos ligados, terça, quinta e domingo, 12:30 surpresa e 20:30 "Quem é esse Pokémon?"
    if (!c.mode) {
      const scheduled = { ...c, enabled: true, mode: "fixo" as const, days: [0, 2, 4], slots: [{ time: "12:30", kind: "SURPRESA" as const }, { time: "20:30", kind: "POKEMON" as const }] };
      await db.setting.upsert({ where: { key: "gamesConfig" }, create: { key: "gamesConfig", value: JSON.stringify(scheduled) }, update: { value: JSON.stringify(scheduled) } });
      Object.assign(c, scheduled);
    }
    return {
      ...DEFAULT_GAMES,
      ...c,
      pokemon: { ...DEFAULT_GAMES.pokemon, ...c.pokemon },
      preco: { ...DEFAULT_GAMES.preco, ...c.preco },
      pokebola: { ...DEFAULT_GAMES.pokebola, ...c.pokebola },
      anagrama: { ...DEFAULT_GAMES.anagrama, ...c.anagrama },
      quiz: { ...DEFAULT_GAMES.quiz, ...c.quiz },
      colecao: { ...DEFAULT_GAMES.colecao, ...c.colecao },
    };
  } catch {
    return DEFAULT_GAMES;
  }
}
export async function saveGamesConfig(c: GamesConfig) {
  await db.setting.upsert({ where: { key: "gamesConfig" }, create: { key: "gamesConfig", value: JSON.stringify(c) }, update: { value: JSON.stringify(c) } });
}

/** Chave da configuração de cada jogo. */
export const GAME_KEY = { POKEMON: "pokemon", PRECO: "preco", POKEBOLA: "pokebola", ANAGRAMA: "anagrama", QUIZ: "quiz", COLECAO: "colecao" } as const;
export const GAME_KINDS = Object.keys(GAME_KEY) as GameKind[];

// ---- utilidades ----
const LETTERS = ["A", "B", "C", "D"];
function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
/** Nome embaralhado (letras maiúsculas separadas), nunca igual ao original. */
function scramble(name: string) {
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, "").split("");
  for (let k = 0; k < 20; k++) {
    const s = shuffle(letters);
    if (s.join("") !== letters.join("")) return s.join(" ");
  }
  return [...letters].reverse().join(" ");
}
/** Resposta de múltipla escolha: "a", "B", "c)", "D." → índice 0..3 */
const choice = (text: string) => {
  const m = text.trim().match(/^([a-d])\s*[).]?$/i);
  return m ? m[1].toUpperCase().charCodeAt(0) - 65 : -1;
};
const pokeName = (dex: number) => (NAMES as string[])[dex - 1] ?? `#${dex}`;
export const artwork = (dex: number, shiny = false) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${shiny ? "shiny/" : ""}${dex}.png`;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/♀/g, "f").replace(/♂/g, "m").replace(/[^a-z0-9]/g, "");
const rand = (n: number) => 1 + Math.floor(Math.random() * n);
const mention = (p: string) => `@${p.replace(/\D/g, "")}`;
const first = (name: string, phone: string) => (name ? name.split(" ")[0] : `…${phone.slice(-4)}`);

function brNow() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", minute: "numeric", weekday: "short", hour12: false }).formatToParts(new Date());
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24,
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd),
  };
}
function startOfDayBR() {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return new Date(`${ymd}T00:00:00-03:00`);
}
async function gameGroup() {
  return (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value ?? "";
}
async function award(phone: string, name: string, points: number, note: string, ignoreCap = false) {
  const { creditGame, credit } = await import("./points");
  // shiny é raro: não conta no limite diário de jogos
  const r = await (ignoreCap ? credit({ phone, name, points, source: "JOGO", note }) : creditGame(phone, name, points, note)).catch(() => ({ ok: false as const, points: 0 }));
  return r.ok ? (r as { points?: number }).points ?? points : 0;
}

// ---- abrir rodadas ----
export async function startRound(kind: GameKind, group?: string) {
  const g = group || (await gameGroup());
  if (!g) throw new Error("Escolha o grupo em Painel → Bot WhatsApp.");
  const c = await getGamesConfig();
  if (await db.gameRound.findFirst({ where: { group: g, status: "ATIVO" } })) throw new Error("Já tem um jogo rolando no grupo.");
  const endsAt = new Date(Date.now() + Math.max(1, c.roundMinutes) * 60_000);
  const min = Math.max(1, c.roundMinutes);
  // activeKey é único: se duas execuções do agendador tentarem abrir ao mesmo tempo, só uma consegue
  const open = async (data: { type: GameKind; answer: string; dataJson: string }) => {
    try {
      return await db.gameRound.create({ data: { ...data, group: g, endsAt, activeKey: g } });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new Error("Já tem um jogo rolando no grupo.");
      throw e;
    }
  };

  if (kind === "ANAGRAMA") {
    const pool = (NAMES as string[]).slice(0, Math.min(c.maxDex, NAMES.length)).filter((n) => /^[A-Za-z]{4,10}$/.test(n));
    const name = pool[Math.floor(Math.random() * pool.length)];
    const r = await open({ type: kind, answer: name, dataJson: JSON.stringify({ dex: (NAMES as string[]).indexOf(name) + 1 }) });
    await sendText(g, `🔀 *POKÉMON EMBARALHADO!*\nDesembaralhe as letras:\n\n*${scramble(name)}*\n\nO primeiro a mandar o nome certo ganha *${c.anagrama.points} MLPB Points*! ⏰ ${min} min`);
    return r;
  }
  if (kind === "QUIZ") {
    const q = (QUIZ as { q: string; a: string; w: string[] }[])[Math.floor(Math.random() * QUIZ.length)];
    const opts = shuffle([q.a, ...q.w.slice(0, 3)]);
    const r = await open({ type: kind, answer: String(opts.indexOf(q.a)), dataJson: JSON.stringify({ q: q.q, opts }) });
    await sendText(g, `🧠 *QUIZ POKÉMON!*\n${q.q}\n\n${opts.map((o, i) => `*${LETTERS[i]})* ${o}`).join("\n")}\n\nResponda só com a letra. Vale a 1ª resposta de cada um! O primeiro a acertar ganha *${c.quiz.points} MLPB Points*. ⏰ ${min} min`);
    return r;
  }
  if (kind === "COLECAO") {
    const where = { active: true, stock: { gt: 0 }, imageUrl: { not: "" }, setName: { not: "" } };
    const sets = (await db.card.findMany({ where, distinct: ["setName"], select: { setName: true } })).map((x) => x.setName);
    if (sets.length < 4) throw new Error("Preciso de cartas de pelo menos 4 coleções diferentes no estoque.");
    const n = await db.card.count({ where });
    const card = await db.card.findFirst({ where, skip: Math.floor(Math.random() * n) });
    if (!card) throw new Error("Carta não encontrada.");
    const opts = shuffle([card.setName, ...shuffle(sets.filter((x) => x !== card.setName)).slice(0, 3)]);
    const r = await open({ type: kind, answer: String(opts.indexOf(card.setName)), dataJson: JSON.stringify({ cardId: card.id, name: card.name, opts }) });
    const img = card.imageUrl.startsWith("http") ? card.imageUrl : `${siteUrl()}${card.imageUrl}`;
    await sendImage(g, img, `📚 *DE QUAL COLEÇÃO É ESTA CARTA?*\n*${card.name}*\n\n${opts.map((o, i) => `*${LETTERS[i]})* ${o}`).join("\n")}\n\nResponda só com a letra. Vale a 1ª resposta de cada um! O primeiro a acertar ganha *${c.colecao.points} MLPB Points*. ⏰ ${min} min`);
    return r;
  }

  if (kind === "POKEMON") {
    const dex = rand(Math.min(c.maxDex, NAMES.length));
    const r = await open({ type: kind, answer: pokeName(dex), dataJson: JSON.stringify({ dex }) });
    await sendImage(g, `${siteUrl()}/api/jogos/silhueta/${r.id}`, `❓ *QUEM É ESSE POKÉMON?*\nO primeiro a mandar o nome certo ganha *${c.pokemon.points} MLPB Points*! ⏰ ${min} min`);
    return r;
  }
  if (kind === "POKEBOLA") {
    const dex = rand(Math.min(c.maxDex, NAMES.length));
    const shiny = Math.random() * 100 < c.pokebola.shinyChance;
    const r = await open({ type: kind, answer: String(dex), dataJson: JSON.stringify({ dex, shiny, name: pokeName(dex) }) });
    await sendImage(
      g,
      artwork(dex, shiny),
      `${shiny ? "✨ *UM POKÉMON SHINY APARECEU!* ✨\n" : ""}🌿 Um *${pokeName(dex)}*${shiny ? " shiny" : ""} selvagem apareceu!\nO primeiro a digitar *!captura* pega e ganha *${shiny ? c.pokebola.shinyPoints : c.pokebola.points} MLPB Points*! ⏰ ${min} min`,
    );
    return r;
  }
  // PRECO: carta do estoque
  const n = await db.card.count({ where: { active: true, stock: { gt: 0 }, priceCents: { gt: 0 }, imageUrl: { not: "" } } });
  if (n === 0) throw new Error("Nenhuma carta com foto e preço no estoque.");
  const card = await db.card.findFirst({ where: { active: true, stock: { gt: 0 }, priceCents: { gt: 0 }, imageUrl: { not: "" } }, skip: Math.floor(Math.random() * n) });
  if (!card) throw new Error("Carta não encontrada.");
  const r = await open({ type: kind, answer: String(card.priceCents), dataJson: JSON.stringify({ cardId: card.id, name: card.name }) });
  const img = card.imageUrl.startsWith("http") ? card.imageUrl : `${siteUrl()}${card.imageUrl}`;
  await sendImage(
    g,
    img,
    `💰 *ADIVINHE O PREÇO!*\n*${card.name}*${card.setName ? ` — ${card.setName}` : ""}${card.number ? ` (${card.number})` : ""} · ${card.condition}\nQuanto ela custa na loja? Responda só com o valor (ex.: *45* ou *R$ 45,90*).\nQuem chegar mais perto ganha *${c.preco.points} MLPB Points*! Vale o 1º palpite de cada um. ⏰ ${min} min`,
  );
  return r;
}

// ---- respostas no grupo ----
/** Confere se a mensagem responde ao jogo ativo. Devolve o que aconteceu (para o registro) ou null. */
export async function gameMessage(msg: { group: string; phone: string; name: string; text: string; fromMe: boolean }): Promise<string | null> {
  const text = msg.text.trim();
  if (!text || msg.fromMe) return null;
  const round = await db.gameRound.findFirst({ where: { group: msg.group, status: "ATIVO", endsAt: { gt: new Date() } } });
  if (!round) return null;
  const c = await getGamesConfig();

  if (round.type === "ANAGRAMA") {
    const t = norm(text);
    const a = norm(round.answer);
    if (!t || !t.includes(a) || t.length > a.length + 10) return null;
    const won = await db.gameRound.updateMany({ where: { id: round.id, status: "ATIVO" }, data: { status: "ENCERRADO", activeKey: null, winnerPhone: phoneKey(msg.phone), winnerName: msg.name } });
    if (!won.count) return null;
    const dex = (JSON.parse(round.dataJson) as { dex: number }).dex;
    const pts = await award(msg.phone, msg.name, c.anagrama.points, `Pokémon embaralhado (${round.answer})`);
    await sendImage(msg.group, artwork(dex), `🎉 ${mention(msg.phone)} desembaralhou! É o *${round.answer}*!${pts ? ` +${pts} MLPB Points 🪙` : ""}`).catch(() => {});
    return `jogo: embaralhado ${round.answer}`;
  }

  if (round.type === "QUIZ" || round.type === "COLECAO") {
    const pick = choice(text);
    if (pick < 0) return null;
    // vale só a 1ª resposta de cada pessoa (evita chutar todas as letras)
    const firstGuess = await db.gameGuess.create({ data: { roundId: round.id, phone: phoneKey(msg.phone), name: msg.name, cents: pick } }).catch(() => null);
    if (!firstGuess || pick !== Number(round.answer)) return null;
    const won = await db.gameRound.updateMany({ where: { id: round.id, status: "ATIVO" }, data: { status: "ENCERRADO", activeKey: null, winnerPhone: phoneKey(msg.phone), winnerName: msg.name } });
    if (!won.count) return null;
    const d = JSON.parse(round.dataJson) as { opts: string[]; cardId?: string; name?: string };
    const quiz = round.type === "QUIZ";
    const pts = await award(msg.phone, msg.name, quiz ? c.quiz.points : c.colecao.points, quiz ? "Quiz Pokémon" : `Qual a coleção (${d.name})`);
    await whapiTextEx(
      msg.group,
      `🎉 ${mention(msg.phone)} acertou! Resposta: *${LETTERS[pick]}) ${d.opts[pick]}*${pts ? ` +${pts} MLPB Points 🪙` : ""}${d.cardId ? `\n\n🛒 Essa carta está à venda: ${siteUrl()}/cartas/${d.cardId}` : ""}`,
      { mentions: [msg.phone] },
    ).catch(() => {});
    return `jogo: ${quiz ? "quiz" : "coleção"} acertou`;
  }

  if (round.type === "POKEMON") {
    const t = norm(text);
    const a = norm(round.answer);
    if (!t || !t.includes(a) || t.length > a.length + 10) return null;
    // garante um vencedor só (corrida entre mensagens)
    const won = await db.gameRound.updateMany({ where: { id: round.id, status: "ATIVO" }, data: { status: "ENCERRADO", activeKey: null, winnerPhone: phoneKey(msg.phone), winnerName: msg.name } });
    if (!won.count) return null;
    const dex = (JSON.parse(round.dataJson) as { dex: number }).dex;
    const pts = await award(msg.phone, msg.name, c.pokemon.points, `Quem é esse Pokémon? (${round.answer})`);
    await sendImage(msg.group, artwork(dex), `🎉 ${mention(msg.phone)} acertou! É o *${round.answer}*!${pts ? ` +${pts} MLPB Points 🪙` : ""}`).catch(() => {});
    return `jogo: acertou ${round.answer}`;
  }

  if (round.type === "PRECO") {
    const m = text.replace(/\s/g, "").match(/^(?:r\$)?(\d{1,6}(?:[.,]\d{1,2})?)$/i);
    if (!m) return null;
    const cents = Math.round(Number(m[1].replace(",", ".")) * 100);
    if (!cents) return null;
    await db.gameGuess.create({ data: { roundId: round.id, phone: phoneKey(msg.phone), name: msg.name, cents } }).catch(() => null); // só o 1º palpite vale
    return null;
  }

  if (round.type === "POKEBOLA" && /^[!/#.](captura|capturar|pokebola|pokébola)\b/i.test(text)) {
    const won = await db.gameRound.updateMany({ where: { id: round.id, status: "ATIVO" }, data: { status: "ENCERRADO", activeKey: null, winnerPhone: phoneKey(msg.phone), winnerName: msg.name } });
    if (!won.count) return null;
    const d = JSON.parse(round.dataJson) as { dex: number; shiny: boolean; name: string };
    await db.capture.create({ data: { phone: phoneKey(msg.phone), name: msg.name, dex: d.dex, pokemon: d.name, shiny: d.shiny } });
    const total = await db.capture.groupBy({ by: ["dex"], where: { phone: phoneKey(msg.phone) } });
    const pts = await award(msg.phone, msg.name, d.shiny ? c.pokebola.shinyPoints : c.pokebola.points, `Pokébola: ${d.name}${d.shiny ? " shiny" : ""}`, d.shiny);
    await whapiTextEx(
      msg.group,
      `🔴⚪ ${mention(msg.phone)} capturou ${d.shiny ? "o ✨*" : "o *"}${d.name}${d.shiny ? " shiny*✨" : "*"}!${pts ? ` +${pts} MLPB Points 🪙` : ""}\n📕 Pokédex: ${total.length} Pokémon. Veja com *!pokedex*.`,
      { mentions: [msg.phone] },
    ).catch(() => {});
    return `jogo: capturou ${d.name}`;
  }
  return null;
}

// ---- encerrar rodadas vencidas ----
async function closeExpired() {
  const due = await db.gameRound.findMany({ where: { status: "ATIVO", endsAt: { lte: new Date() } } });
  const c = await getGamesConfig();
  for (const r of due) {
    const done = await db.gameRound.updateMany({ where: { id: r.id, status: "ATIVO" }, data: { status: "ENCERRADO", activeKey: null } });
    if (!done.count) continue;
    try {
      if (r.type === "POKEMON") {
        const dex = (JSON.parse(r.dataJson) as { dex: number }).dex;
        await sendImage(r.group, artwork(dex), `⏰ Tempo esgotado! Era o *${r.answer}*. Ninguém acertou dessa vez.`);
      } else if (r.type === "ANAGRAMA") {
        const dex = (JSON.parse(r.dataJson) as { dex: number }).dex;
        await sendImage(r.group, artwork(dex), `⏰ Tempo esgotado! Era o *${r.answer}*. Ninguém desembaralhou dessa vez.`);
      } else if (r.type === "QUIZ" || r.type === "COLECAO") {
        const d = JSON.parse(r.dataJson) as { opts: string[]; cardId?: string };
        const k = Number(r.answer);
        await sendText(r.group, `⏰ Tempo esgotado! A resposta era *${LETTERS[k]}) ${d.opts[k]}*.${d.cardId ? `\n\n🛒 Essa carta está à venda: ${siteUrl()}/cartas/${d.cardId}` : ""}`);
      } else if (r.type === "POKEBOLA") {
        const d = JSON.parse(r.dataJson) as { name: string; shiny: boolean };
        await sendText(r.group, `💨 O ${d.name}${d.shiny ? " shiny" : ""} fugiu! Fica para a próxima.`);
      } else {
        const d = JSON.parse(r.dataJson) as { cardId: string; name: string };
        const price = Number(r.answer);
        const guesses = await db.gameGuess.findMany({ where: { roundId: r.id }, orderBy: { createdAt: "asc" } });
        const best = [...guesses].sort((a, b) => Math.abs(a.cents - price) - Math.abs(b.cents - price) || a.createdAt.getTime() - b.createdAt.getTime())[0];
        let line = "Ninguém palpitou. 😅";
        if (best) {
          await db.gameRound.update({ where: { id: r.id }, data: { winnerPhone: best.phone, winnerName: best.name } });
          const pts = await award(best.phone, best.name, c.preco.points, `Adivinhe o preço (${d.name})`);
          line = `🏆 Mais perto: *${first(best.name, best.phone)}* com ${formatBRL(best.cents)}${pts ? ` (+${pts} MLPB Points 🪙)` : ""}`;
        }
        await sendText(r.group, `💰 *${d.name}* custa *${formatBRL(price)}*!\n${line}\n\n🛒 Está à venda: ${siteUrl()}/cartas/${d.cardId}`);
      }
    } catch (e) {
      await log("erro-jogos", { round: r.id, error: String(e) });
    }
  }
}

// ---- agendador ----
/** Roda a cada minuto: encerra rodadas vencidas e, de vez em quando, abre uma nova dentro da janela. */
export async function gamesTick() {
  await closeExpired();
  const c = await getGamesConfig();
  if (!c.enabled) return;
  const g = await gameGroup();
  if (!g) return;
  const { hour, minute, weekday } = brNow();
  if (!c.days.includes(weekday)) return;
  if (await db.gameRound.findFirst({ where: { group: g, status: "ATIVO" } })) return;

  // modo fixo: começa no horário marcado (tolerância de 15 min se o agendador atrasar)
  if (c.mode === "fixo") {
    const nowMin = hour * 60 + minute;
    for (const s of [...c.slots].sort((a, b) => a.time.localeCompare(b.time))) {
      const [h, m] = s.time.split(":").map(Number);
      const at = h * 60 + m;
      if (!Number.isFinite(at) || nowMin < at || nowMin > at + 15) continue;
      const since = new Date(startOfDayBR().getTime() + at * 60_000);
      if (await db.gameRound.findFirst({ where: { group: g, createdAt: { gte: since } } })) continue;
      const enabled = GAME_KINDS.filter((k) => c[GAME_KEY[k]].enabled);
      // surpresa: sorteia; se o jogo sorteado não puder abrir (ex.: estoque sem coleções), tenta outro
      const order = s.kind === "SURPRESA" ? shuffle(enabled) : [s.kind];
      for (const kind of order) {
        try {
          await startRound(kind, g);
          return;
        } catch (e) {
          await log("erro-jogos", { acao: "abrir", kind, error: String(e) });
          if (String(e).includes("Já tem um jogo")) return;
        }
      }
      return;
    }
    return;
  }

  if (hour < c.startHour || hour >= c.endHour) return;
  const last = await db.gameRound.findFirst({ where: { group: g }, orderBy: { createdAt: "desc" } });
  if (last && Date.now() - last.createdAt.getTime() < c.minGapMinutes * 60_000) return;

  const today = startOfDayBR();
  const counts = await db.gameRound.groupBy({ by: ["type"], where: { group: g, createdAt: { gte: today } }, _count: true });
  const done = (k: GameKind) => counts.find((x) => x.type === k)?._count ?? 0;
  const left: [GameKind, number][] = GAME_KINDS.map((k): [GameKind, number] => [k, c[GAME_KEY[k]].enabled ? c[GAME_KEY[k]].perDay - done(k) : 0]).filter(([, n]) => n > 0);
  const remaining = left.reduce((s, [, n]) => s + n, 0);
  if (remaining === 0) return;
  // distribui as rodadas que faltam ao longo do resto da janela
  const minutesLeft = Math.max(1, (c.endHour - hour) * 60 - minute);
  if (Math.random() > Math.min(1, (1.5 * remaining) / minutesLeft)) return;
  let pick = Math.random() * remaining;
  const kind = left.find(([, n]) => (pick -= n) < 0)?.[0] ?? left[0][0];
  await startRound(kind, g).catch((e) => log("erro-jogos", { acao: "abrir", kind, error: String(e) }));
}

// ---- Pokédex ----
export async function pokedexText(phone: string, name: string) {
  const k = phoneKey(phone);
  const all = await db.capture.findMany({ where: { phone: k }, orderBy: { createdAt: "desc" } });
  if (all.length === 0) return `📕 ${mention(phone)}, sua Pokédex está vazia. Fique de olho: quando um Pokémon selvagem aparecer, digite *!captura*!`;
  const unique = new Set(all.map((c) => c.dex)).size;
  const shinies = all.filter((c) => c.shiny);
  const last = all.slice(0, 5).map((c) => `${c.shiny ? "✨" : "•"} #${c.dex} ${c.pokemon}`);
  return [
    `📕 *Pokédex de ${first(name, k)}*`,
    `${unique} Pokémon diferentes (${all.length} capturas)${shinies.length ? ` · ✨ ${shinies.length} shiny` : ""}`,
    "",
    "Últimas capturas:",
    ...last,
  ].join("\n");
}
