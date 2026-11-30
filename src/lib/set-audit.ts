import "server-only";
import { db } from "./db";
import { numKey, numTotal, sameNumber } from "./catalog";
import { getSet, listSets, type TcgSet } from "./tcgdex-sets";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export type AuditRow = {
  id: string; name: string; number: string; setName: string; language: string; finish: string; condition: string; stock: number; active: boolean;
  suggestion: string; suggestedSetId: string; confident: boolean; reason: string;
};

/** Coleções oficiais que têm esse nome (inglês, português ou o nome que o site usa, ex.: "ME: Ascended Heroes"). */
function setsNamed(sets: TcgSet[], setName: string) {
  const n = norm(setName);
  if (!n) return [];
  return sets.filter((s) => [s.nameEn, s.namePt].filter(Boolean).some((x) => {
    const o = norm(x);
    return n === o || (o.length >= 6 && n.endsWith(o));
  }));
}

/**
 * Cartas cuja coleção no site não bate com o número (ex.: "129/159" cadastrada em "ME: Ascended Heroes", que tem 217 cartas).
 * Sugere a coleção certa pelo total + número + nome da carta.
 */
export async function auditSetNames(): Promise<AuditRow[]> {
  const sets = await listSets();
  const cards = await db.card.findMany({
    where: { kind: "CARTA" },
    select: { id: true, name: true, setName: true, number: true, language: true, finish: true, condition: true, stock: true, active: true },
  });
  // nome que o site já usa para cada coleção oficial (o mais comum entre as cartas que estão certas)
  const usedName = new Map<string, Map<string, number>>();
  const suspicious: typeof cards = [];
  for (const c of cards) {
    const t = numTotal(c.number);
    if (!/^\d+$/.test(t)) continue; // sem total ou promo: não dá para conferir
    // cartas asiáticas têm coleções e totais próprios (ex.: M6a 038/103): não dá para conferir pela base ocidental
    if (/japon|chin|corean/i.test(c.language)) continue;
    const named = setsNamed(sets, c.setName);
    if (!named.length) continue; // nome de coleção desconhecido: não mexe
    const ok = named.find((s) => String(s.official) === t || String(s.total) === t);
    if (ok) {
      const m = usedName.get(ok.id) ?? new Map<string, number>();
      m.set(c.setName, (m.get(c.setName) ?? 0) + 1);
      usedName.set(ok.id, m);
    } else suspicious.push(c);
  }
  const setCache = new Map<string, Awaited<ReturnType<typeof getSet>> | null>();
  const loadSet = async (id: string) => {
    if (!setCache.has(id)) setCache.set(id, await getSet(id).catch(() => null));
    return setCache.get(id)!;
  };
  const words = (s: string) => new Set(s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/'s\b/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4));

  const out: AuditRow[] = [];
  for (const c of suspicious) {
    const t = numTotal(c.number);
    const candidates = sets.filter((s) => String(s.official) === t);
    let best: { set: TcgSet; nameOk: boolean } | null = null;
    let matches = 0;
    for (const s of candidates) {
      const full = await loadSet(s.id);
      const card = full?.cards.find((x) => numKey(x.number) === numKey(c.number) && sameNumber(x.number, c.number));
      if (!card) continue;
      const cw = words(c.name);
      const nameOk = [card.name, card.namePt].some((n) => n && (norm(n) === norm(c.name) || [...words(n)].some((w) => cw.has(w))));
      if (nameOk) {
        matches++;
        best = { set: s, nameOk: true };
      } else if (!best) best = { set: s, nameOk: false };
    }
    const suggestionName = best
      ? [...(usedName.get(best.set.id) ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || best.set.namePt || best.set.nameEn
      : "";
    out.push({
      ...c,
      suggestion: suggestionName,
      suggestedSetId: best?.set.id ?? "",
      confident: !!best && best.nameOk && matches === 1,
      reason: !best ? `nenhuma coleção com ${t} cartas tem esse número` : best.nameOk ? `${best.set.nameEn}${best.set.namePt ? ` / ${best.set.namePt}` : ""} tem "${c.name}" no nº ${c.number}` : `${best.set.nameEn} tem ${t} cartas, mas o nome não confere — confira`,
    });
  }
  return out.sort((a, b) => a.setName.localeCompare(b.setName) || a.number.localeCompare(b.number));
}

/**
 * Corrige a coleção das cartas escolhidas. Se já existir a mesma versão (coleção + número + idioma + tipo + estado),
 * soma o estoque na que já existia e tira a duplicada do catálogo — assim não fica cadastro a mais.
 */
export async function fixSetNames(fixes: { id: string; setName: string }[]) {
  let moved = 0, merged = 0;
  for (const f of fixes) {
    const c = await db.card.findUnique({ where: { id: f.id } });
    if (!c || !f.setName.trim()) continue;
    const twins = await db.card.findMany({
      where: { id: { not: c.id }, kind: "CARTA", setName: f.setName.trim(), language: c.language, finish: c.finish, condition: c.condition },
      select: { id: true, number: true, stock: true, active: true },
    });
    const twin = twins.find((x) => sameNumber(x.number, c.number));
    if (twin) {
      await db.card.update({ where: { id: twin.id }, data: { stock: twin.stock + c.stock, active: twin.active || c.active } });
      const used = await db.orderItem.count({ where: { cardId: c.id } });
      if (used) await db.card.update({ where: { id: c.id }, data: { active: false, stock: 0, setName: f.setName.trim() } });
      else await db.card.delete({ where: { id: c.id } });
      merged++;
    } else {
      await db.card.update({ where: { id: c.id }, data: { setName: f.setName.trim() } });
      moved++;
    }
  }
  return { moved, merged };
}
