import Link from "next/link";
import { db } from "@/lib/db";
import { toBrtParts } from "@/lib/auction-draft";
import { medalsOf, prizesOf, ranking, totalOf, unmatched } from "@/lib/pokedex";
import { AliasRow, DeliverButton, EventForm, ExternalForm, RecomputeButton } from "./Forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pokédex MLPB — Painel" };

export default async function DexAdmin({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e: sel } = await searchParams;
  const events = await db.dexEvent.findMany({ orderBy: { startsAt: "desc" } });
  const ev = events.find((x) => x.id === sel) ?? events[0] ?? null;
  const tomorrow = new Date(Date.now() + 86400_000);
  const s = toBrtParts(tomorrow), end = toBrtParts(new Date(tomorrow.getTime() + 60 * 86400_000));
  const blank = {
    title: "Pokédex MLPB · Complete Kanto", region: "Kanto", dexFrom: 1, dexTo: 151, startDate: s.date, startTime: "00:00", endDate: end.date, endTime: "23:59", public: false,
    prizes: [{ place: 1, text: "R$ 300 em crédito na loja + frete grátis", creditCents: 30000, frete: 1 }, { place: 2, text: "R$ 150 em crédito na loja + frete grátis", creditCents: 15000, frete: 1 }, { place: 3, text: "R$ 75 em crédito na loja + frete grátis", creditCents: 7500, frete: 1 }],
    medals: [{ pct: 25, points: 250 }, { pct: 50, points: 500 }, { pct: 75, points: 750 }, { pct: 100, points: 1000 }],
  };
  const [rank, miss] = ev ? await Promise.all([ranking(ev.id, 30), unmatched(ev.id)]) : [[], []];
  const medals = ev ? await db.dexMedal.findMany({ where: { eventId: ev.id } }) : [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">📕 Pokédex MLPB (eventos)</h1>
        <Link href="/pokedex" target="_blank" className="text-sm text-brand underline">ver página ↗</Link>
        {events.length > 0 && <Link href="/admin/pokedex?e=novo" className="btn-outline ml-auto text-sm">＋ Novo evento</Link>}
      </div>
      {events.length > 1 && <div className="flex flex-wrap gap-2 text-sm">{events.map((x) => <Link key={x.id} href={`/admin/pokedex?e=${x.id}`} className={`rounded-full border px-3 py-1 ${x.id === ev?.id ? "border-brand text-brand" : "border-slate-600"}`}>{x.title}</Link>)}</div>}
      {ev && sel !== "novo" ? (
        <>
          <EventForm key={ev.id} initial={{ id: ev.id, title: ev.title, region: ev.region, dexFrom: ev.dexFrom, dexTo: ev.dexTo, startDate: toBrtParts(ev.startsAt).date, startTime: toBrtParts(ev.startsAt).time, endDate: toBrtParts(ev.endsAt).date, endTime: toBrtParts(ev.endsAt).time, public: ev.public, prizes: prizesOf(ev).length ? prizesOf(ev) : blank.prizes, medals: medalsOf(ev).length ? medalsOf(ev) : blank.medals }} />
          <section className="card space-y-2 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2"><p className="font-bold">🏆 Ranking (com contato)</p><span className="ml-auto flex flex-wrap gap-2"><RecomputeButton id={ev.id} /><DeliverButton id={ev.id} done={!!ev.finishedAt} /></span></div>
            <p className="text-xs text-slate-500">Atualiza sozinho a cada 5 minutos. Contam: pedidos pagos no site, arremates pagos (leilões do site e do grupo) e compras de fora lançadas abaixo — no período do evento.</p>
            {rank.length ? (
              <table className="w-full text-left">
                <thead className="text-xs text-slate-500"><tr><th>#</th><th>Nome</th><th>WhatsApp</th><th className="pr-4 text-right">Pokémon</th><th>Medalhas</th></tr></thead>
                <tbody>{rank.map((r) => (
                  <tr key={r.participant} className="border-t border-slate-800"><td className="py-1">{r.pos}º</td><td>{r.name || "—"}</td><td className="text-slate-400">+{r.participant}</td><td className="pr-4 text-right font-bold">{r.count}/{totalOf(ev)}</td>
                    <td>{medals.filter((m) => m.participant === r.participant).map((m) => `${m.pct}%`).join(" · ")}</td></tr>
                ))}</tbody>
              </table>
            ) : <p className="text-slate-500">Ninguém pontuou ainda.</p>}
          </section>
          <ExternalForm />
          <section className="card space-y-1 p-4">
            <p className="text-sm font-bold">❓ Cartas compradas que o site não reconheceu ({miss.length})</p>
            <p className="text-xs text-slate-500">Diga qual Pokémon é (nº da Pokédex, ex.: 6 = Charizard; vários separados por vírgula) ou <b>0</b> se não é Pokémon (treinador, energia…). O site aprende e passa a contar.</p>
            {miss.slice(0, 80).map((m) => <AliasRow key={m.name} name={m.name} times={m.times} />)}
            {!miss.length && <p className="text-sm text-green-300">✔ Tudo reconhecido.</p>}
          </section>
        </>
      ) : (
        <EventForm initial={blank} />
      )}
    </div>
  );
}
