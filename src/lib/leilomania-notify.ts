import "server-only";
import { db } from "./db";
import { hostIdFromRef, leilomaniaLinks } from "./leilomania";
import { fmtDate } from "./auctions";
import { log, sendImage, sendText } from "./zapi";

// Avisos automáticos no grupo sobre os leilões da loja na Leilomania (só dados públicos: título, horários, foto):
//  • começa em 15, 10 e 5 min (sem marcar ninguém)
//  • começou (marca todos) — se os avisos oficiais da Leilomania estiverem ligados, eles mandam este
//  • termina em 15, 10 e 5 min (sem marcar ninguém)
//  • terminou (marca todos)
const API = (process.env.LEILOMANIA_API_URL || "https://api.leilomania.com.br/api").replace(/\/+$/, "");
const KEY = "lmAnnounced";
const STEPS = [15, 10, 5];

type A = { id: string; title: string; startTime: string; endTime: string; hostId: string; isPrivate?: boolean; itemCount?: number };
type State = { s?: number[]; started?: boolean; e?: number[]; ended?: boolean };

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { Accept: "application/json" }, next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Leilomania ${r.status}`);
  return (await r.json()) as T;
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** Próximo lembrete (15/10/5 min) que ainda não foi mandado para esse momento; null se nenhum. */
function dueStep(msLeft: number, sent: number[]) {
  if (msLeft <= 0) return null;
  const mins = msLeft / 60_000;
  const due = STEPS.filter((m) => mins <= m && !sent.includes(m));
  return due.length ? Math.min(...due) : null;
}

async function post(group: string, text: string, opts: { tagAll?: boolean; cover?: string } = {}) {
  const { whapiEnabled, whapiTextEx } = await import("./whapi");
  if (opts.tagAll && whapiEnabled()) {
    // marca todos sem mostrar os @ (igual ao !all)
    const { groupInfo } = await import("./moderation");
    const { WHATSAPP_NUMBER } = await import("./whatsapp");
    const { phoneKey } = await import("./phone");
    const info = await groupInfo(group).catch(() => null);
    const people = info ? info.participants.map((p) => p.phone).filter((p) => phoneKey(p) !== phoneKey(WHATSAPP_NUMBER)) : [];
    await whapiTextEx(group, text, { mentions: people });
  } else if (opts.cover) await sendImage(group, opts.cover, text);
  else await sendText(group, text);
}

export async function leilomaniaNotifyTick() {
  const off = await db.setting.findUnique({ where: { key: "lmNotify" } });
  if (off?.value === "off") return;
  const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
  if (!group) return;
  const links = await leilomaniaLinks();
  const host = hostIdFromRef(links.refUrl);
  if (!host) return;
  const hook = await import("./leilomania-webhook").then((m) => m.getLmHookConfig()).catch(() => null);
  const officialStart = !!hook?.key && hook.types.includes("starting"); // a Leilomania já avisa o início
  const tagAll = hook?.tagEveryone !== false;

  const all = await getJson<A[]>("/auctions");
  const now = Date.now();
  const mine = all.filter((a) => a.hostId?.toLowerCase() === host.toLowerCase() && !a.isPrivate);

  const row = await db.setting.findUnique({ where: { key: KEY } });
  let done: Record<string, State> = {};
  try { done = JSON.parse(row?.value || "{}"); } catch {}
  const save = () => db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: JSON.stringify(done) }, update: { value: JSON.stringify(done) } });

  for (const a of mine) {
    const start = new Date(a.startTime).getTime();
    const end = new Date(a.endTime).getTime();
    const st = (done[a.id] ??= {});
    st.s ??= [];
    st.e ??= [];
    const url = `https://leilomania.com.br/auction/${a.id}`;
    let text = "";
    let tag = false;
    let cover = false;

    const sStep = dueStep(start - now, st.s);
    const eStep = now >= start ? dueStep(end - now, st.e) : null;
    if (sStep) {
      st.s.push(...STEPS.filter((m) => m >= sStep));
      text = `⏰ O leilão *${a.title}* na Leilomania começa em *${Math.max(1, Math.round((start - now) / 60_000))} minutos* (às ${hhmm(start)})!${a.itemCount ? ` ${a.itemCount} cartas.` : ""}\n\n👉 ${url}\n📝 Sem cadastro na Leilomania? Faça pelo nosso link: ${links.refUrl}`;
      cover = sStep === 15;
    } else if (!st.started && now >= start && now - start <= 30 * 60_000 && now < end) {
      st.started = true;
      st.s = [...STEPS];
      if (officialStart) { await save(); continue; }
      text = `🟣🔥 *Começou o leilão na Leilomania!*\n\n*${a.title}*${a.itemCount ? `\n🃏 ${a.itemCount} cartas` : ""}\n🏁 Termina: *${fmtDate(new Date(end))}*\n\n👉 Dar lance: ${url}\n📝 Sem cadastro? Faça pelo nosso link: ${links.refUrl}`;
      tag = tagAll;
    } else if (eStep) {
      st.e.push(...STEPS.filter((m) => m >= eStep));
      text = `⏳ Faltam *${Math.max(1, Math.round((end - now) / 60_000))} minutos* para acabar o leilão *${a.title}* na Leilomania (termina às ${hhmm(end)}). Corre pra dar seu lance 👉 ${url}`;
    } else if (!st.ended && now >= end && now - end <= 30 * 60_000) {
      st.ended = true;
      st.e = [...STEPS];
      text = `🏁 *Terminou o leilão ${a.title}* na Leilomania! Obrigado a todos que participaram 🧡\n\nQuem arrematou recebe as instruções de pagamento pela Leilomania. Fique de olho no próximo leilão!`;
      tag = tagAll;
    } else continue;

    // marca antes de enviar: nunca manda o mesmo aviso duas vezes
    await save();
    const img = cover
      ? await getJson<{ imageUrl?: string | null }[]>(`/auctions/${a.id}/items`).then((l) => l.find((i) => /^https?:\/\//.test(i.imageUrl ?? ""))?.imageUrl ?? "").catch(() => "")
      : "";
    try {
      await post(group, text, { tagAll: tag, cover: img });
      await log("leilomania-aviso", { leilao: a.id, texto: text.slice(0, 60) });
    } catch (e) {
      await log("erro-leilomania-aviso", { leilao: a.id, error: String(e) });
    }
  }
  // limpa leilões que já saíram da lista
  for (const id of Object.keys(done)) if (!all.some((a) => a.id === id)) delete done[id];
  await save();
}
