import "server-only";
import { db } from "./db";
import { hostIdFromRef, leilomaniaLinks } from "./leilomania";
import { fmtDate } from "./auctions";
import { log, sendImage, sendText } from "./zapi";

// Avisos automáticos no grupo sobre os leilões da loja na Leilomania:
// 1 hora antes de começar e quando começa. Usa só dados públicos (título, horário, fotos das cartas).
const API = (process.env.LEILOMANIA_API_URL || "https://api.leilomania.com.br/api").replace(/\/+$/, "");
const KEY = "lmAnnounced";

type A = { id: string; title: string; startTime: string; endTime: string; hostId: string; isPrivate?: boolean; itemCount?: number; status?: string };

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { Accept: "application/json" }, next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Leilomania ${r.status}`);
  return (await r.json()) as T;
}

export async function leilomaniaNotifyTick() {
  const off = await db.setting.findUnique({ where: { key: "lmNotify" } });
  if (off?.value === "off") return;
  // com os avisos oficiais da Leilomania configurados, eles mandam lembretes/início — não duplica
  const hook = await import("./leilomania-webhook").then((m) => m.getLmHookConfig()).catch(() => null);
  if (hook?.key) return;
  const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
  if (!group) return;
  const links = await leilomaniaLinks();
  const host = hostIdFromRef(links.refUrl);
  if (!host) return;
  const all = await getJson<A[]>("/auctions");
  const now = Date.now();
  const mine = all.filter((a) => a.hostId?.toLowerCase() === host.toLowerCase() && !a.isPrivate);
  if (!mine.length) return;

  const row = await db.setting.findUnique({ where: { key: KEY } });
  let done: Record<string, { pre?: boolean; start?: boolean }> = {};
  try { done = JSON.parse(row?.value || "{}"); } catch {}
  const save = () => db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: JSON.stringify(done) }, update: { value: JSON.stringify(done) } });

  for (const a of mine) {
    const start = new Date(a.startTime).getTime();
    const end = new Date(a.endTime).getTime();
    const st = (done[a.id] ??= {});
    const url = `https://leilomania.com.br/auction/${a.id}`;
    const kind = !st.pre && start - now > 0 && start - now <= 60 * 60_000 ? "pre" : !st.start && now >= start && now - start <= 30 * 60_000 && now < end ? "start" : null;
    if (!kind) continue;
    // marca antes de enviar: nunca manda o mesmo aviso duas vezes
    if (kind === "pre") st.pre = true;
    else st.start = st.pre = true;
    await save();
    const cover = await getJson<{ imageUrl?: string | null }[]>(`/auctions/${a.id}/items`).then((l) => l.find((i) => /^https?:\/\//.test(i.imageUrl ?? ""))?.imageUrl ?? "").catch(() => "");
    const text = [
      kind === "pre" ? `⏰ *Daqui a pouco tem leilão na Leilomania!*` : `🟣🔥 *Começou o leilão na Leilomania!*`,
      "",
      `*${a.title}*`,
      ...(a.itemCount ? [`🃏 ${a.itemCount} cartas`] : []),
      ...(kind === "pre" ? [`🕒 Começa: *${fmtDate(new Date(start))}*`] : []),
      `🏁 Termina: *${fmtDate(new Date(end))}*`,
      "",
      `👉 Dar lance: ${url}`,
      `📝 Ainda não tem cadastro na Leilomania? Faça antes pelo nosso link: ${links.refUrl}`,
    ].join("\n");
    try {
      if (cover) await sendImage(group, cover, text);
      else await sendText(group, text);
      await log("leilomania-aviso", { leilao: a.id, tipo: kind });
    } catch (e) {
      await log("erro-leilomania-aviso", { leilao: a.id, error: String(e) });
    }
  }
  // limpa leilões antigos do registro
  for (const id of Object.keys(done)) if (!all.some((a) => a.id === id)) delete done[id];
  await save();
}
