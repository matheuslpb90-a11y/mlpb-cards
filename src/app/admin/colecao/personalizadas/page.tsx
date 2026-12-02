import Link from "next/link";
import { db } from "@/lib/db";
import { NewSet, SetBox } from "./Editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Coleções personalizadas — Painel" };

export default async function CustomSetsPage() {
  const sets = await db.customSet.findMany({ orderBy: { createdAt: "desc" }, include: { cards: { orderBy: [{ position: "asc" }, { number: "asc" }] } } });
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin/colecao" className="text-sm text-slate-400">← Cadastrar coleção</Link>
        <h1 className="text-2xl font-bold">⭐ Coleções personalizadas</h1>
        <p className="text-sm text-slate-500">
          Para coleções que não existem nas bases de cartas (ex.: exclusivas da China, como Gem Pack Vol. 4). Crie a coleção, cole a lista de cartas
          (número e nome) e, se quiser, envie a foto de cada uma. Depois ela aparece no <b>📚 Cadastrar coleção</b> com ⭐, para marcar o estoque igual às outras.
        </p>
      </div>
      <NewSet />
      {sets.map((s) => <SetBox key={s.id} set={{ id: s.id, name: s.name, code: s.code, language: s.language, cards: s.cards.map((c) => ({ id: c.id, number: c.number, name: c.name, imageUrl: c.imageUrl })) }} />)}
      {!sets.length && <p className="card p-6 text-center text-sm text-slate-500">Nenhuma coleção personalizada ainda.</p>}
    </div>
  );
}
