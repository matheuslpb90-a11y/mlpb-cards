/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { phoneKey } from "@/lib/phone";
import { formatBRL } from "@/lib/money";
import { aliases, currentEvent, medalTarget, medalsOf, prizesOf, ranking, totalOf } from "@/lib/pokedex";
import { dexFromName, pokemonName } from "@/lib/pokedex/match";
import { maskName } from "@/lib/web-auction/ladder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pokédex MLPB — complete Kanto e ganhe prêmios", description: "Cada Pokémon diferente que você compra na MLPB Cards marca sua Pokédex. Medalhas, pontos e prêmios para quem completar mais." };

const sprite = (dex: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dex}.png`;
const REGIONS = [{ name: "Johto", from: 152, to: 251 }, { name: "Hoenn", from: 252, to: 386 }, { name: "Sinnoh", from: 387, to: 493 }];

function timeLeft(ms: number) {
  if (ms <= 0) return "encerrado";
  const d = Math.floor(ms / 86400_000), h = Math.floor((ms % 86400_000) / 3600_000);
  return d ? `${d} dia${d > 1 ? "s" : ""}` : `${h} h`;
}

export default async function PokedexPage() {
  // Uma Pokédex só: o endereço antigo leva para a Minha Pokédex (o painel do evento continua para o admin)
  const viewer = await getCurrentUser();
  if (viewer?.role !== "ADMIN") redirect("/colecao/pokedex");
  const user = await getCurrentUser();
  const isAdmin = user?.role === "ADMIN";
  const ev = await currentEvent(isAdmin);
  if (!ev) return <div className="card mx-auto max-w-xl p-8 text-center"><p className="text-4xl">📕</p><h1 className="text-xl font-bold">Pokédex MLPB</h1><p className="text-slate-500">O próximo evento está chegando. Fique de olho no grupo!</p></div>;

  const now = Date.now();
  const started = ev.startsAt.getTime() <= now, ended = ev.endsAt.getTime() < now;
  const total = totalOf(ev);
  const me = user?.phone ? phoneKey(user.phone) : "";
  const [mine, myMedals, rank] = await Promise.all([
    me ? db.dexEntry.findMany({ where: { eventId: ev.id, participant: me }, select: { dex: true } }) : Promise.resolve([]),
    me ? db.dexMedal.findMany({ where: { eventId: ev.id, participant: me } }) : Promise.resolve([]),
    ranking(ev.id, 100),
  ]);
  const owned = new Set(mine.map((m) => m.dex));
  const count = owned.size;
  const medals = medalsOf(ev);
  const next = medals.find((m) => count < medalTarget(ev, m.pct));
  const myPos = rank.find((r) => r.participant === me)?.pos;
  const pct = Math.round((count / total) * 100);

  // 🎯 Caçada: cartas à venda dos Pokémon que ainda faltam
  const al = await aliases();
  const stock = await db.card.findMany({ where: { active: true, kind: "CARTA", stock: { gt: 0 } }, select: { id: true, name: true, number: true, setName: true, imageUrl: true, priceCents: true }, orderBy: { priceCents: "asc" }, take: 3000 });
  const hunt: { dex: number; card: (typeof stock)[number] }[] = [];
  const seenDex = new Set<number>();
  for (const c of stock) {
    const d = dexFromName(c.name, al).find((x) => x >= ev.dexFrom && x <= ev.dexTo && !owned.has(x) && !seenDex.has(x));
    if (d) { seenDex.add(d); hunt.push({ dex: d, card: c }); }
    if (hunt.length >= 24) break;
  }

  return (
    <div className="space-y-5">
      <Link href="/colecao/pokedex" className="card flex items-center gap-3 border-brand/50 p-3 text-sm hover:border-brand">
        <span className="text-2xl">📕</span>
        <span className="flex-1">Esta é a Pokédex do <strong>evento da loja</strong> (conta as compras na MLPB). Para catalogar <strong>todas as cartas que você já tem</strong>, use a <strong>Minha Pokédex</strong>.</span>
        <span className="text-brand">→</span>
      </Link>
      {!ev.public && <p className="rounded bg-amber-950/50 p-2 text-center text-sm text-amber-200">🔒 Modo teste — só admins veem esta página. Ative “Público” em Painel → Pokédex.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-3xl font-black">📕 {ev.title}</h1>
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${ended ? "bg-white/10" : started ? "bg-green-600 text-white" : "bg-brand text-black"}`}>{ended ? "Encerrado" : started ? `Aberto · termina em ${timeLeft(ev.endsAt.getTime() - now)}` : `Começa em ${timeLeft(ev.startsAt.getTime() - now)}`}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {/* progresso */}
          <section className="card flex flex-wrap items-center gap-5 p-5">
            <div className="relative h-28 w-28 shrink-0 rounded-full" style={{ background: `conic-gradient(#ff7a00 ${pct * 3.6}deg, #2a2a2a 0)` }}>
              <div className="absolute inset-2 flex flex-col items-center justify-center rounded-full bg-[#141414]"><b className="text-3xl">{count}</b><span className="text-xs text-slate-400">de {total}</span></div>
            </div>
            <div className="min-w-[200px] flex-1 space-y-1">
              {user ? (
                next ? <p className="text-lg">Faltam <b className="text-brand">{medalTarget(ev, next.pct) - count}</b> Pokémon para a medalha de <b>{next.pct}%</b> (+{next.points} pontos).</p>
                  : <p className="text-lg font-bold text-green-300">🎉 Pokédex de {ev.region} completa!</p>
              ) : <p className="text-lg"><Link href="/entrar?next=/pokedex" className="text-brand underline">Entre na sua conta</Link> para ver sua Pokédex.</p>}
              {myPos && <p className="text-sm text-slate-400">Você está em <b className="text-white">{myPos}º</b> no ranking.</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {medals.map((m) => {
                  const got = myMedals.some((x) => x.pct === m.pct);
                  return <span key={m.pct} className={`rounded-full border px-3 py-1 text-xs font-bold ${got ? "border-brand bg-brand/20 text-brand" : "border-slate-700 text-slate-500"}`}>{got ? "🏅" : "🔒"} {m.pct}% · {m.points} pts</span>;
                })}
              </div>
            </div>
          </section>

          {/* prêmios */}
          <section className="card space-y-3 bg-gradient-to-br from-orange-950/60 to-black p-5">
            <p className="font-bold">🏆 Prêmios de {ev.region}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {prizesOf(ev).sort((a, b) => a.place - b.place).map((p) => (
                <div key={p.place} className={`rounded-xl border p-3 text-center ${p.place === 1 ? "border-yellow-400 bg-yellow-400/10" : p.place === 2 ? "border-slate-300 bg-white/5" : "border-orange-700 bg-orange-900/20"}`}>
                  <p className="text-3xl">{p.place === 1 ? "🥇" : p.place === 2 ? "🥈" : "🥉"}</p>
                  <p className="text-sm font-bold">{p.text}</p>
                </div>
              ))}
            </div>
            <p className="text-center text-xs text-slate-500">Vale para quem tiver mais Pokémon diferentes de {ev.region} no fim do evento (empate: quem chegou primeiro). Crédito para usar em compras na MLPB.</p>
          </section>

          {/* Pokédex */}
          <section className="card space-y-3 p-4">
            <p className="font-bold">📖 Sua Pokédex de {ev.region}</p>
            <div className="grid grid-cols-6 gap-1 sm:grid-cols-10 lg:grid-cols-12">
              {Array.from({ length: total }, (_, i) => ev.dexFrom + i).map((d) => {
                const has = owned.has(d);
                return (
                  <div key={d} title={`#${d} ${pokemonName(d)}`} className={`relative rounded-lg p-0.5 text-center ${has ? "bg-brand/15" : "bg-white/5"}`}>
                    <img src={sprite(d)} alt={pokemonName(d)} loading="lazy" className={`mx-auto aspect-square w-full ${has ? "" : "opacity-25 grayscale"}`} />
                    <span className="block text-[9px] text-slate-500">#{String(d).padStart(3, "0")}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* caçada */}
          {hunt.length > 0 && (
            <section className="card space-y-3 p-4">
              <p className="font-bold">🎯 Caçada: Pokémon que {user ? "faltam para você" : "estão"} à venda na loja</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {hunt.map(({ dex, card }) => (
                  <Link key={card.id} href={`/cartas/${card.id}`} className="rounded-lg bg-white/5 p-1.5 text-xs hover:bg-white/10">
                    {card.imageUrl ? <img src={card.imageUrl} alt="" loading="lazy" className="aspect-[63/88] w-full rounded object-cover" /> : <img src={sprite(dex)} alt="" className="aspect-square w-full" />}
                    <span className="block truncate font-semibold">{card.name}</span>
                    <span className="block text-brand">{formatBRL(card.priceCents)}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="card space-y-1 p-4 text-sm text-slate-400">
            <p className="font-bold text-white">Como funciona</p>
            <p>• Cada <b>Pokémon diferente</b> de {ev.region} (nº {ev.dexFrom} a {ev.dexTo}) que você comprar na MLPB durante o evento marca sua Pokédex: compras pagas no site, arremates pagos nos leilões (site e grupo) e compras nos nossos leilões da Leilomania e Cartinha.gg.</p>
            <p>• Qualquer versão vale (ex, V, Full Art, outra coleção…), mas o mesmo Pokémon só conta uma vez. Cartas duplas contam os dois.</p>
            <p>• Medalhas em {medals.map((m) => `${m.pct}%`).join(", ")} dão MLPB Points. No fim, o top 3 do ranking leva os prêmios.</p>
          </section>
        </div>

        {/* lateral: ranking e próximas regiões */}
        <aside className="space-y-4">
          <section className="card space-y-2 p-4">
            <p className="font-bold">🏆 Ranking de {ev.region}</p>
            {rank.length ? rank.slice(0, 20).map((r) => (
              <div key={r.participant} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${r.participant === me ? "bg-brand/15" : ""}`}>
                <span className="w-7 text-center font-bold">{r.pos <= 3 ? ["🥇", "🥈", "🥉"][r.pos - 1] : `${r.pos}º`}</span>
                <span className="flex-1 truncate">{r.participant === me ? "Você" : maskName(r.name || "Treinador")}</span>
                <span className="font-bold">{r.count}<span className="text-xs text-slate-500">/{total}</span></span>
              </div>
            )) : <p className="text-sm text-slate-500">{started ? "Ninguém pontuou ainda — seja o primeiro!" : "O ranking começa quando o evento abrir."}</p>}
          </section>
          <section className="grid grid-cols-3 gap-2">
            {REGIONS.map((r) => <div key={r.name} className="card p-3 text-center text-sm text-slate-500"><p>🔒 {r.name}</p><p className="text-xs">Em breve</p></div>)}
          </section>
        </aside>
      </div>
    </div>
  );
}
