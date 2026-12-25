import Link from "next/link";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { fillMissingImages, listAsianSets, listSets } from "@/lib/tcgdex-sets";
import { aliases } from "@/lib/pokedex";
import { PokedexBoard } from "./PokedexBoard";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Minha Pokédex — catalogue suas cartas Pokémon | MLPB Cards",
  description: "Monte sua Pokédex completa de cartas: marque os Pokémon que você já tem pelo número da carta e coleção, veja o que falta e não compre repetida.",
};

export default async function MyPokedexPage() {
  const user = await getCurrentUser();
  const [sets, asian, al, picks, entries] = await Promise.all([
    listSets().catch(() => []),
    listAsianSets().catch(() => []),
    aliases().catch(() => ({})),
    user ? db.dexPick.findMany({ where: { userId: user.id }, select: { dex: true, cardId: true, setId: true, number: true, name: true, image: true } }) : Promise.resolve([]),
    user ? db.collectionEntry.findMany({ where: { userId: user.id, qty: { gt: 0 } }, select: { cardId: true, setId: true, number: true, name: true, image: true, qty: true } }) : Promise.resolve([]),
  ]);
  // cartas salvas antes sem foto: busca a imagem agora e guarda
  // fotos da MYP não abrem fora do site deles: trata como sem foto
  for (const e of entries) if (e.image.includes("mypcards.com")) e.image = "";
  for (const p of picks) if (p.image.includes("mypcards.com")) p.image = "";
  const missing = entries.filter((e) => !e.image);
  if (user && missing.length) {
    const fixed = await fillMissingImages(missing, 20).catch(() => missing);
    for (const f of fixed) {
      if (!f.image) continue;
      await db.collectionEntry.updateMany({ where: { userId: user.id, cardId: f.cardId }, data: { image: f.image.slice(0, 300) } }).catch(() => {});
      const e = entries.find((x) => x.cardId === f.cardId);
      if (e) e.image = f.image;
    }
  }
  const noImg = picks.filter((p) => !p.image);
  if (user && noImg.length) {
    for (const f of await fillMissingImages(noImg, 20).catch(() => noImg)) {
      if (!f.image) continue;
      await db.dexPick.updateMany({ where: { userId: user.id, dex: f.dex }, data: { image: f.image.slice(0, 300) } }).catch(() => {});
      const p = picks.find((x) => x.dex === f.dex);
      if (p) p.image = f.image;
    }
  }
  return (
    <div className="space-y-5">
      <Link href="/colecao" className="text-sm text-brand hover:underline">← Minha coleção</Link>
      <div>
        <h1 className="text-3xl font-black">📕 Minha Pokédex</h1>
        <p className="text-slate-600">Monte a sua Pokédex do seu jeito: escolha a carta que representa cada Pokémon. Toda carta que você adiciona também fica guardada em Minha coleção. Antes de comprar, confira aqui para não levar repetida.</p>
      </div>
      {!user && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-brand/50 p-5">
          <p>Para salvar sua Pokédex, entre ou crie sua conta (é grátis).</p>
          <div className="flex gap-2">
            <Link href="/entrar?next=/colecao/pokedex" className="btn-primary">Entrar</Link>
            <Link href="/cadastro?next=/colecao/pokedex" className="btn-outline">Criar conta</Link>
          </div>
        </div>
      )}
      <PokedexBoard
        logged={Boolean(user)}
        sets={[...sets.map((s) => ({ id: s.id, name: s.namePt || s.nameEn, nameEn: s.nameEn, code: s.code })), ...asian.map((s) => ({ id: s.id, name: `${s.name} (${s.code})`, nameEn: "", code: s.code }))]}
        aliases={al}
        initial={entries}
        initialPicks={picks}
      />
    </div>
  );
}
