import "server-only";
import { createHash } from "crypto";
import { db } from "./db";
import { log, sendText } from "./zapi";

// Notícias de Pokémon TCG no grupo do WhatsApp.
//  • Fontes: Google News (Brasil, em português, e mundo, em inglês) — só manchetes públicas.
//  • Com ANTHROPIC_API_KEY na Vercel: o Claude escolhe as mais importantes, junta repetidas e traduz as de fora.
//  • Sem a chave: posta só as notícias brasileiras (já em português), sem tradução.
//  • Posta nos horários escolhidos no painel (horário de Brasília), sem marcar ninguém.

export type NewsConfig = { on: boolean; hours: number[]; perPost: number };
const CONFIG_KEY = "newsConfig";
const SLOT_KEY = "newsLastSlot";
const DEFAULT: NewsConfig = { on: false, hours: [10, 19], perPost: 3 };

export async function getNewsConfig(): Promise<NewsConfig> {
  const row = await db.setting.findUnique({ where: { key: CONFIG_KEY } });
  try {
    const c = { ...DEFAULT, ...(row ? JSON.parse(row.value) : {}) } as NewsConfig;
    c.hours = [...new Set(c.hours.map(Number).filter((h) => h >= 0 && h <= 23))].sort((a, b) => a - b);
    c.perPost = Math.min(5, Math.max(1, Number(c.perPost) || 3));
    return c;
  } catch {
    return { ...DEFAULT };
  }
}

export async function saveNewsConfig(c: NewsConfig) {
  const value = JSON.stringify(c);
  await db.setting.upsert({ where: { key: CONFIG_KEY }, create: { key: CONFIG_KEY, value }, update: { value } });
}

export const newsAiEnabled = () => !!process.env.ANTHROPIC_API_KEY?.trim();

// ---------------- busca das manchetes ----------------

export type Candidate = { key: string; title: string; source: string; url: string; lang: "pt" | "en"; publishedAt: Date | null };

const FEEDS: { lang: "pt" | "en"; url: string }[] = [
  {
    lang: "pt",
    url: `https://news.google.com/rss/search?q=${encodeURIComponent('("Pokémon TCG" OR "Estampas Ilustradas" OR "cartas Pokémon" OR "card game Pokémon") when:2d')}&hl=pt-BR&gl=BR&ceid=BR:pt-419`,
  },
  {
    lang: "en",
    url: `https://news.google.com/rss/search?q=${encodeURIComponent('("Pokémon TCG" OR "Pokemon TCG" OR "Pokémon Trading Card Game") when:2d')}&hl=en-US&gl=US&ceid=US:en`,
  },
];

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .trim();

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : "";
};

/** Chave para não repetir: título sem o " - Fonte" do final, sem acentos e pontuação. */
export function newsKey(title: string) {
  const t = title
    .replace(/\s+-\s+[^-]+$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return createHash("sha1").update(t).digest("hex");
}

export function parseRss(xml: string, lang: "pt" | "en"): Candidate[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  return items
    .map((it) => {
      const source = tag(it, "source");
      let title = tag(it, "title");
      if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
      const d = new Date(tag(it, "pubDate"));
      return { key: newsKey(title), title, source, url: tag(it, "link"), lang, publishedAt: isNaN(d.getTime()) ? null : d };
    })
    .filter((c) => c.title && /^https?:\/\//.test(c.url));
}

async function fetchCandidates(): Promise<Candidate[]> {
  const all: Candidate[] = [];
  for (const f of FEEDS) {
    try {
      const r = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MLPBCardsBot/1.0)" }, cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      all.push(...parseRss(await r.text(), f.lang));
    } catch (e) {
      await log("noticias-erro", { feed: f.lang, error: String(e) });
    }
  }
  const since = Date.now() - 3 * 86400_000;
  const seen = new Set<string>();
  const fresh = all.filter((c) => (!c.publishedAt || c.publishedAt.getTime() > since) && !seen.has(c.key) && seen.add(c.key));
  if (!fresh.length) return [];
  const old = await db.newsItem.findMany({ where: { key: { in: fresh.map((c) => c.key) } }, select: { key: true } });
  const known = new Set(old.map((o) => o.key));
  return fresh
    .filter((c) => !known.has(c.key))
    .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, 40);
}

// ---------------- escolha + tradução ----------------

export type Picked = Candidate & { titlePt: string; summary: string };

const SYSTEM = `Você é o editor de notícias do grupo de WhatsApp da MLPB Cards, uma loja brasileira de cartas Pokémon (Pokémon Estampas Ilustradas / Pokémon TCG).
Você recebe manchetes recentes do Google News (do Brasil em português e do mundo em inglês) e escolhe as mais importantes para os colecionadores e jogadores do grupo.

Priorize: novas coleções e revelações de cartas, datas de lançamento (principalmente no Brasil), produtos especiais, campeonatos (Regionais, Internacionais, Mundial), rotação e banimentos, mudanças de regras, grandes notícias do mercado de cartas e anúncios oficiais da The Pokémon Company.
O Pokémon TCG Pocket (jogo de celular) é secundário: só inclua se for algo grande. Prefira fontes do Brasil a fontes de Portugal.
Descarte: notícias só de videogame, anime ou filme sem relação com as cartas; promoções/ofertas de loja; listas genéricas e clickbait; notícias repetidas (a mesma história em fontes ou idiomas diferentes conta uma vez só — prefira a versão em português) e assuntos que já foram postados.

Para cada notícia escolhida, escreva em português do Brasil:
- "titulo": a manchete traduzida/adaptada, curta e natural (mantenha nomes oficiais de coleções e Pokémon como são usados no Brasil; se não souber o nome brasileiro, mantenha o original).
- "resumo": uma frase curta explicando a notícia. Use SÓ o que a manchete diz — não invente datas, preços, cartas ou detalhes que não estejam nela.

Se nada for relevante, devolva a lista vazia. Escolha no máximo o número pedido.`;

async function pickWithClaude(cands: Candidate[], max: number, recent: string[]): Promise<{ index: number; titulo: string; resumo: string }[]> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const z = await import("zod/v4");
  const Schema = z.object({
    noticias: z.array(z.object({ index: z.number().int(), titulo: z.string(), resumo: z.string() })),
  });
  const client = new Anthropic();
  const list = cands
    .map((c, i) => `[${i}] (${c.lang === "pt" ? "Brasil/PT" : "Mundo/EN"}) ${c.title} — ${c.source || "?"}${c.publishedAt ? ` (${c.publishedAt.toISOString().slice(0, 10)})` : ""}`)
    .join("\n");
  const res = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(Schema) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `Escolha no máximo ${max} notícias.\n\nJá postadas nos últimos dias (não repita o mesmo assunto):\n${recent.length ? recent.map((t) => `- ${t}`).join("\n") : "(nenhuma)"}\n\nManchetes novas:\n${list}`,
      },
    ],
  });
  // Sem resposta válida (recusa ou corte) é falha, não "nada relevante": pickNews cai para as brasileiras.
  if (res.stop_reason === "refusal" || !res.parsed_output) throw new Error(`Claude sem resposta válida (${res.stop_reason})`);
  const used = new Set<number>();
  return res.parsed_output.noticias
    .filter((n) => n.index >= 0 && n.index < cands.length && !used.has(n.index) && used.add(n.index) && n.titulo.trim())
    .slice(0, max);
}

/** Escolhe as notícias desta rodada (não posta nada). */
export async function pickNews(max: number): Promise<{ picked: Picked[]; candidates: Candidate[]; ai: boolean; error?: string }> {
  const candidates = await fetchCandidates();
  if (!candidates.length) return { picked: [], candidates, ai: newsAiEnabled() };
  if (newsAiEnabled()) {
    try {
      const recent = await db.newsItem.findMany({
        where: { postedAt: { gte: new Date(Date.now() - 7 * 86400_000) } },
        orderBy: { postedAt: "desc" },
        take: 30,
        select: { title: true, titlePt: true },
      });
      const chosen = await pickWithClaude(candidates, max, recent.map((r) => r.titlePt || r.title));
      return { picked: chosen.map((c) => ({ ...candidates[c.index], titlePt: c.titulo.trim(), summary: c.resumo.trim() })), candidates, ai: true };
    } catch (e) {
      await log("noticias-erro", { etapa: "claude", error: String(e) });
      // segue sem IA: só as brasileiras
      const pt = candidates.filter((c) => c.lang === "pt").slice(0, max);
      return { picked: pt.map((c) => ({ ...c, titlePt: c.title, summary: "" })), candidates, ai: false, error: String(e) };
    }
  }
  const pt = candidates.filter((c) => c.lang === "pt" && !/pocket|oferta|promo[cç][aã]o|desconto|black friday/i.test(c.title)).slice(0, max);
  return { picked: pt.map((c) => ({ ...c, titlePt: c.title, summary: "" })), candidates, ai: false };
}

export function formatNews(picked: Picked[]) {
  const blocks = picked.map((p) => {
    const flag = p.lang === "pt" ? "🇧🇷" : "🌎";
    const src = p.source ? ` _(${p.source}${p.lang === "en" ? ", traduzido" : ""})_` : p.lang === "en" ? " _(traduzido)_" : "";
    return `${flag} *${p.titlePt}*${src}${p.summary ? `\n${p.summary}` : ""}\n🔗 ${p.url}`;
  });
  return `📰 *Notícias Pokémon TCG*\n\n${blocks.join("\n\n")}`;
}

/** Busca, escolhe e posta no grupo. Marca tudo o que foi avaliado para não repetir. */
export async function postNews(max: number): Promise<{ posted: number; text?: string; error?: string }> {
  const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
  if (!group) return { posted: 0, error: "Grupo do bot não configurado (Painel → Bot WhatsApp)." };
  const { picked, candidates, ai, error } = await pickNews(max);
  // marca como vistas: com IA, todas as avaliadas; sem IA, só as brasileiras (as de fora ficam para quando tiver tradução)
  const evaluated = ai ? candidates : candidates.filter((c) => c.lang === "pt").slice(0, max);
  const pickedKeys = new Map(picked.map((p) => [p.key, p]));
  for (const c of evaluated) {
    const p = pickedKeys.get(c.key);
    await db.newsItem
      .create({ data: { key: c.key, title: c.title, titlePt: p?.titlePt ?? "", source: c.source, url: c.url, lang: c.lang, publishedAt: c.publishedAt } })
      .catch(() => {});
  }
  if (!picked.length) return { posted: 0, error };
  const text = formatNews(picked);
  await sendText(group, text);
  await db.newsItem.updateMany({ where: { key: { in: picked.map((p) => p.key) } }, data: { postedAt: new Date() } });
  await log("noticias", { posted: picked.length, ai });
  return { posted: picked.length, text, error };
}

const brNow = () => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hour: Number(g("hour")) };
};

/** Chamado pelo agendador (a cada minuto): posta uma vez em cada horário escolhido. */
export async function newsTick() {
  const c = await getNewsConfig();
  if (!c.on) return;
  const { date, hour } = brNow();
  if (!c.hours.includes(hour)) return;
  const slot = `${date}-${hour}`;
  await db.setting.upsert({ where: { key: SLOT_KEY }, create: { key: SLOT_KEY, value: "" }, update: {} });
  // só um processo pega o horário
  const won = await db.setting.updateMany({ where: { key: SLOT_KEY, NOT: { value: slot } }, data: { value: slot } });
  if (won.count !== 1) return;
  await postNews(c.perPost).catch((e) => log("noticias-erro", { error: String(e) }));
}
