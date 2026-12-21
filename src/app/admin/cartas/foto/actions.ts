"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { FINISHES, LANGUAGES, variantKey } from "@/lib/catalog";
import { logActivity } from "@/lib/activity";
import type { LookupCard } from "@/lib/card-search";
import type { ScannedCard } from "@/lib/card-scan";

/** 1º passo: a IA lê a foto do lote e devolve a lista de cartas (sem preço). */
export async function scanPhotoAction(dataUrl: string): Promise<{ cards?: ScannedCard[]; error?: string }> {
  await requireAdmin();
  const { scanCardsPhoto, scanEnabled } = await import("@/lib/card-scan");
  if (!scanEnabled()) return { error: "A leitura por foto precisa da chave da IA (ANTHROPIC_API_KEY) no Vercel." };
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { error: "Formato de imagem inválido." };
  if (m[2].length > 3_900_000) return { error: "Foto grande demais. Tente de novo (o site reduz sozinho)." };
  try {
    const cards = await scanCardsPhoto(m[2], m[1] as "image/jpeg");
    return { cards };
  } catch (e) {
    console.error("[foto-lote] erro na IA", e);
    return { error: `Não consegui ler a foto agora (${e instanceof Error ? e.message.slice(0, 160) : "erro"}). Tente de novo.` };
  }
}

export type MatchResult = {
  candidates: LookupCard[];
  name: string;
  setName: string;
  number: string;
  rarity: string;
  imageUrl: string;
  priceCents: number | null;
  priceBasis: string;
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const firstWord = (s: string) => norm(s.split(/\s+/)[0] ?? "");
function nameMatches(found: string, names: string[]) {
  const f = norm(found);
  return names.some((n) => {
    const x = norm(n);
    return !!x && (f.includes(x) || x.includes(f) || (firstWord(found).length > 2 && firstWord(found) === firstWord(n)));
  });
}

/** 2º passo (uma carta por vez): acha a carta na base (imagem oficial, coleção, número) e o preço de mercado. */
export async function matchCardAction(card: ScannedCard): Promise<MatchResult> {
  await requireAdmin();
  const { searchByCode, searchByName, getJson, TCGDEX } = await import("@/lib/card-search");
  const names = [...new Set([card.name, card.nameEn].filter(Boolean))];
  const code = card.number.replace(/\s+/g, "").toUpperCase();
  const numOnly = code.split("/")[0];
  let candidates: LookupCard[] = [];

  // 1) pelo número impresso (mais preciso), conferindo o nome
  if (code.length >= 2) {
    const r = await searchByCode(code, card.language).catch(() => ({ results: [] as LookupCard[] }));
    const ok = r.results.filter((c) => nameMatches(c.name, names));
    candidates = ok.length ? [...ok, ...r.results.filter((c) => !ok.includes(c))] : [];
  }
  // 2) pelo nome (+ número), em português e em inglês
  if (!candidates.length) {
    for (const n of names) {
      const r = await searchByName(n, numOnly, card.language).catch(() => ({ results: [] as LookupCard[] }));
      if (r.results.length) {
        candidates = r.results;
        break;
      }
    }
  }
  // sem número: tenta só pelo nome, sem filtrar número
  if (!candidates.length && numOnly) {
    const r = await searchByName(card.nameEn || card.name, "", card.language).catch(() => ({ results: [] as LookupCard[] }));
    candidates = r.results;
  }
  const seen = new Set<string>();
  candidates = candidates.filter((c) => !seen.has(c.imageSmall) && seen.add(c.imageSmall)).slice(0, 12);

  const best = candidates[0];
  let name = best?.name || card.name;
  let setName = best?.setName || card.setName;
  let number = best?.number || card.number;
  let rarity = best?.rarity || "";
  // completa coleção/raridade pela TCGdex
  if (best?.tcgdexId && (!setName || !rarity)) {
    try {
      const d = await getJson(`${TCGDEX}/${best.lang || "en"}/cards/${encodeURIComponent(best.tcgdexId)}`);
      const total = d?.set?.cardCount?.official;
      name = d?.name || name;
      setName = setName || d?.set?.name || "";
      number = total && /^\d+$/.test(String(d?.localId)) ? `${d.localId}/${total}` : number;
      rarity = rarity || d?.rarity || "";
    } catch {
      /* segue com o que tem */
    }
  }

  // preço de mercado no Brasil (MYP), pela versão (idioma + acabamento)
  let priceCents: number | null = best?.priceCents ?? null;
  let priceBasis = best?.priceBasis ?? "";
  try {
    const { mypFind, mypPrice } = await import("@/lib/myp");
    for (const n of [card.nameEn, card.name, name]) {
      if (!n) continue;
      const list = await mypFind(n, number || card.number);
      const p = list[0] ? mypPrice(list[0], card.language, card.finish) : null;
      if (p) {
        priceCents = p.cents;
        priceBasis = p.basis;
        break;
      }
    }
  } catch {
    /* sem preço: você digita */
  }

  return { candidates, name, setName, number, rarity, imageUrl: best?.imageLarge || best?.imageSmall || "", priceCents, priceBasis };
}

export type ScanItem = {
  name: string;
  setName: string;
  number: string;
  rarity: string;
  language: string;
  finish: string;
  condition: string;
  priceCents: number;
  stock: number;
  imageUrl: string;
};

const CONDITIONS = ["M", "NM", "SP", "MP", "HP", "DMG"];

/** 3º passo: cadastra as cartas conferidas (soma no estoque se a mesma versão já existe). */
export async function saveScannedAction(items: ScanItem[]): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  if (!items.length) return { error: "Nenhuma carta marcada." };
  if (items.length > 300) return { error: "Máximo de 300 cartas por vez." };
  const langs = LANGUAGES.map((l) => l.value as string);
  for (const [i, it] of items.entries()) {
    if (!it.name.trim()) return { error: `Carta ${i + 1}: falta o nome.` };
    if (!it.setName.trim()) return { error: `Carta ${i + 1} (${it.name}): falta a coleção.` };
    if (!Number.isInteger(it.priceCents) || it.priceCents <= 0) return { error: `Carta ${i + 1} (${it.name}): falta o preço.` };
    if (!Number.isInteger(it.stock) || it.stock < 1 || it.stock > 999) return { error: `Carta ${i + 1} (${it.name}): quantidade inválida.` };
    if (!langs.includes(it.language) || !(FINISHES as readonly string[]).includes(it.finish) || !CONDITIONS.includes(it.condition))
      return { error: `Carta ${i + 1} (${it.name}): idioma, tipo ou estado inválido.` };
    if (it.imageUrl && !/^https?:\/\//.test(it.imageUrl)) it.imageUrl = "";
  }

  const { usableImage } = await import("@/lib/card-image");
  const { variantsForCard } = await import("@/lib/stock-variants");
  let created = 0;
  let summed = 0;
  // de 4 em 4 (a troca de imagem consulta a base oficial)
  for (let i = 0; i < items.length; i += 4) {
    await Promise.all(
      items.slice(i, i + 4).map(async (it) => {
        const data = {
          kind: "CARTA",
          name: it.name.trim(),
          game: "Pokémon",
          setName: it.setName.trim(),
          number: it.number.trim(),
          rarity: it.rarity.trim(),
          condition: it.condition,
          finish: it.finish,
          language: it.language,
          priceCents: it.priceCents,
          stock: it.stock,
          imageUrl: it.imageUrl
            ? await Promise.race([
                usableImage(it.imageUrl, [], it.name, it.number).catch(() => it.imageUrl),
                new Promise<string>((ok) => setTimeout(() => ok(it.imageUrl), 5000)),
              ])
            : "",
          active: true,
        };
        const same = (await variantsForCard(data.name, data.setName, data.number)).find((e) => variantKey(e) === variantKey(data));
        if (same) {
          await db.card.update({ where: { id: same.id }, data: { stock: same.stock + data.stock, priceCents: data.priceCents, active: true } });
          summed++;
        } else {
          await db.card.create({ data });
          created++;
        }
      }),
    );
  }
  await logActivity("cards_photo", `Cadastrou ${created + summed} carta(s) por foto de lote (${created} novas, ${summed} somadas ao estoque)`);
  revalidatePath("/");
  revalidatePath("/admin/cartas");
  return { ok: `${created + summed} carta(s) cadastrada(s): ${created} nova(s)${summed ? ` e ${summed} somada(s) ao estoque que já existia` : ""}.` };
}
