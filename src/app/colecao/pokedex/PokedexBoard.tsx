"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import NAMES from "@/data/pokemon-names.json";
import { dexFromName } from "@/lib/pokedex/match";
import type { FoundCard } from "@/lib/tcgdex-sets";
import { bumpCardAction, fillDexFromCollectionAction, findCardsAction, mypMatchAction, mypNameAction, setDexPickAction, type Pick } from "../actions";

type SetInfo = { id: string; name: string; nameEn: string; code: string };
type Entry = { cardId: string; setId: string; number: string; name: string; image: string; qty: number };

const TOTAL = (NAMES as string[]).length;
const sprite = (dex: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dex}.png`;
const GENS: [string, number, number][] = [
  ["Todas", 1, TOTAL], ["Kanto", 1, 151], ["Johto", 152, 251], ["Hoenn", 252, 386], ["Sinnoh", 387, 493], ["Unova", 494, 649],
  ["Kalos", 650, 721], ["Alola", 722, 809], ["Galar", 810, 905], ["Paldea", 906, TOTAL],
];
const pad = (n: number) => String(n).padStart(4, "0");
const artwork = (dex: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dex}.png`;
const clean = (v: string) => v.trim().toUpperCase().replace(/\//g, "_").replace(/[^\w.]/g, "").slice(0, 16);

export function PokedexBoard({ logged, sets, aliases, initial, initialPicks }: { logged: boolean; sets: SetInfo[]; aliases: Record<string, number[]>; initial: Entry[]; initialPicks: Pick[] }) {
  const [entries, setEntries] = useState<Entry[]>(initial);
  const [picks, setPicks] = useState<Record<number, Pick>>(() => Object.fromEntries(initialPicks.map((p) => [p.dex, p])));
  const [gen, setGen] = useState(0);
  const [show, setShow] = useState<"todos" | "tenho" | "faltam">("todos");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  // cadastro rápido
  const [mode, setMode] = useState<"numero" | "nome">("numero");
  const [setQuery, setSetQuery] = useState("");
  const [setId, setSetId] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [found, setFound] = useState<(FoundCard & { edition?: string })[]>([]);
  const [editions, setEditions] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const numRef = useRef<HTMLInputElement>(null);
  const [manual, setManual] = useState(false);
  const [mPoke, setMPoke] = useState("");
  const [mSet, setMSet] = useState("");
  const [mNum, setMNum] = useState("");
  function addManual() {
    const dex = (NAMES as string[]).findIndex((n) => n.toLowerCase() === mPoke.trim().toLowerCase()) + 1;
    if (!dex) return setMsg("Escolha o Pokémon na lista (nome em inglês, ex.: Tinkatink).");
    if (!clean(mSet) || !clean(mNum)) return setMsg("Preencha a sigla da coleção e o número da carta.");
    const name = (NAMES as string[])[dex - 1];
    const set = mSet, num = mNum;
    start(async () => {
      // tenta achar a carta de verdade na MYP (foto real); se não achar, usa a arte do Pokémon
      const m = await mypMatchAction({ dex, set, number: num }).catch(() => ({ card: undefined }));
      if (m.card) {
        setEditions((e) => ({ ...e, [m.card!.setId]: `MYP · ${m.card!.edition ?? set}` }));
        bump(m.card, 1);
      } else bump({ cardId: `man-${dex}-${clean(set)}-${clean(num)}`, setId: `man-${clean(set)}`, number: num.trim().slice(0, 20), name, image: artwork(dex) }, 1);
    });
    setManual(false);
    setMPoke("");
    setMNum("");
  }

  const setName_ = useMemo(() => new Map(sets.map((s) => [s.id, s.name])), [sets]);
  const byDex = useMemo(() => {
    const m = new Map<number, Entry[]>();
    for (const e of entries) for (const d of dexFromName(e.name, aliases)) m.set(d, [...(m.get(d) ?? []), e]);
    return m;
  }, [entries, aliases]);
  const qtyOf = (cardId: string) => entries.find((e) => e.cardId === cardId)?.qty ?? 0;

  const [, from, to] = GENS[gen];
  const range = useMemo(() => Array.from({ length: to - from + 1 }, (_, i) => from + i), [from, to]);
  const haveInRange = range.filter((d) => picks[d]).length;
  const canFill = [...byDex.keys()].filter((d) => !picks[d]).length;
  const shown = range.filter((d) => {
    const t = q.trim().toLowerCase();
    if (t && !(NAMES as string[])[d - 1].toLowerCase().includes(t) && String(d) !== t.replace(/^#?0*/, "")) return false;
    if (show === "tenho") return !!picks[d];
    if (show === "faltam") return !picks[d];
    return true;
  });

  const setMatches = useMemo(() => {
    const t = setQuery.trim().toLowerCase();
    if (!t || setName_.get(setId) === setQuery) return [];
    return sets.filter((s) => s.code.toLowerCase() === t || `${s.name} ${s.nameEn} ${s.id} ${s.code}`.toLowerCase().includes(t)).slice(0, 8);
  }, [sets, setQuery, setId, setName_]);

  function search() {
    setMsg("");
    setFound([]);
    start(async () => {
      const [r, m] = await Promise.all([
        findCardsAction(mode === "numero" ? { setId: setId || undefined, number } : { name }),
        mode === "nome" ? mypNameAction(name).catch(() => ({ cards: [] })) : Promise.resolve({ cards: [] }),
      ]);
      const fromMyp = (r.cards ?? []).filter((c) => (c as { edition?: string }).edition);
      if (fromMyp.length) setEditions((e) => ({ ...e, ...Object.fromEntries(fromMyp.map((c) => [c.setId, `MYP · ${(c as { edition?: string }).edition}`])) }));
      if (m.cards.length) {
        setEditions((e) => ({ ...e, ...Object.fromEntries(m.cards.map((c) => [c.setId, `MYP · ${c.edition ?? ""}`])) }));
        const seen = new Set((r.cards ?? []).map((c) => c.cardId));
        r.cards = [...(r.cards ?? []), ...m.cards.filter((c) => !seen.has(c.cardId))];
        if (r.error) delete r.error;
      }
      if (r.error) {
        if (mode === "numero") {
          // não está em nenhuma base: abre o cadastro manual já com a sigla e o número
          const t = number.trim().replace(/\s+/g, " ");
          const m = t.match(/^((?=[a-z0-9]*[a-z])[a-z0-9]{2,8})[ -]+(\d{1,4}(?: ?\/ ?\d{1,4})?)$/i) ?? t.match(/^([a-z0-9]{0,6}[a-z])(\d{1,4}(?: ?\/ ?\d{1,4})?)$/i);
          setManual(true);
          setMSet(m ? m[1].toUpperCase() : setId ? "" : setQuery);
          setMNum(m ? m[2] : t);
          setMsg("Essa carta não está nas bases de cartas. Escolha o Pokémon no cadastro manual abaixo (a sigla e o número já estão preenchidos) e toque em Adicionar.");
        } else setMsg(`${r.error} Se for uma coleção que a busca não tem, use “Cadastrar manualmente” logo abaixo.`);
      }
      else {
        setFound(r.cards ?? []);
        if ((r.cards?.length ?? 0) >= 60) setMsg("Muitas cartas com esse número. Digite também o total (ex.: 025/165) ou escolha a coleção.");
      }
    });
  }
  function bump(c: FoundCard | Entry, delta: 1 | -1) {
    if (!logged) return setMsg("Entre na sua conta para salvar sua Pokédex (é grátis).");
    start(async () => {
      const r = await bumpCardAction({ setId: c.setId, cardId: c.cardId, number: c.number, name: c.name, image: c.image }, delta);
      if (r.error) return setMsg(r.error);
      const qty = r.qty ?? 0;
      setEntries((list) => {
        const rest = list.filter((e) => e.cardId !== c.cardId);
        return qty > 0 ? [...rest, { cardId: c.cardId, setId: c.setId, number: c.number, name: c.name, image: c.image, qty }] : rest;
      });
      if (delta === 1 && "cardId" in c && !("qty" in c)) {
        const dex = dexFromName(c.name, aliases);
        const empty = dex.filter((d) => !picks[d]);
        for (const d of empty) choose(d, c);
        setMsg(
          empty.length
            ? `✅ ${c.name} (${c.number}) entrou na sua Pokédex e na coleção.`
            : dex.length
              ? `✅ ${c.name} (${c.number}) guardada na coleção. ${(NAMES as string[])[dex[0] - 1]} já tem outra carta na Pokédex — para trocar, toque em “Usar na Pokédex”.`
              : `✅ ${c.name} (${c.number}) guardada na coleção.`,
        );
        if (mode === "numero" && setId) {
          setFound([]);
          setNumber("");
          numRef.current?.focus();
        }
      }
    });
  }

  function choose(dex: number, c: FoundCard | Entry | null) {
    if (!logged) return setMsg("Entre na sua conta para salvar sua Pokédex (é grátis).");
    const prev = picks[dex];
    setPicks((p) => {
      const n = { ...p };
      if (c) n[dex] = { dex, cardId: c.cardId, setId: c.setId, number: c.number, name: c.name, image: c.image };
      else delete n[dex];
      return n;
    });
    start(async () => {
      const r = await setDexPickAction(dex, c ? { setId: c.setId, cardId: c.cardId, number: c.number, name: c.name, image: c.image } : null);
      if (r.error) {
        setMsg(r.error);
        setPicks((p) => { const n = { ...p }; if (prev) n[dex] = prev; else delete n[dex]; return n; });
      }
    });
  }
  function fillFromCollection() {
    if (!confirm(`Colocar na Pokédex uma carta da sua coleção para cada Pokémon que ainda está vazio (${canFill})? Depois você pode trocar qualquer uma.`)) return;
    start(async () => {
      const r = await fillDexFromCollectionAction();
      if (r.error) return setMsg(r.error);
      setPicks((p) => ({ ...p, ...Object.fromEntries((r.picks ?? []).map((x) => [x.dex, x])) }));
      setMsg(`✅ ${r.picks?.length ?? 0} Pokémon preenchidos com cartas da sua coleção.`);
    });
  }

  const status = (c: FoundCard) => {
    const dex = dexFromName(c.name, aliases);
    const same = qtyOf(c.cardId);
    if (same) return <p className="text-sm font-semibold text-amber-600">⚠️ Você já tem esta carta na coleção ({same}x).</p>;
    if (!dex.length) return <p className="text-sm text-slate-500">Carta sem Pokémon (treinador/energia).</p>;
    const had = dex.filter((d) => picks[d]);
    const inColl = dex.filter((d) => byDex.has(d));
    return had.length ? (
      <p className="text-sm font-semibold text-amber-600">⚠️ {had.map((d) => (NAMES as string[])[d - 1]).join(" e ")} já tem carta na sua Pokédex.</p>
    ) : inColl.length ? (
      <p className="text-sm font-semibold text-amber-600">⚠️ Você já tem {inColl.map((d) => (NAMES as string[])[d - 1]).join(" e ")} na coleção ({inColl.reduce((s, d) => s + (byDex.get(d)?.length ?? 0), 0)} carta(s)), mas ainda não na Pokédex.</p>
    ) : (
      <p className="text-sm font-semibold text-green-600">🆕 Pokémon novo na sua Pokédex!</p>
    );
  };

  const openCards = open ? byDex.get(open) ?? [] : [];

  return (
    <div className="space-y-5">
      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">➕ Cadastrar carta</h2>
          <div className="flex gap-1 text-sm">
            {(["numero", "nome"] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); setFound([]); setMsg(""); }} className={`rounded-full px-3 py-1 ${mode === m ? "bg-brand text-white" : "bg-slate-100"}`}>
                {m === "numero" ? "Número" : "Nome"}
              </button>
            ))}
          </div>
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); search(); }}>
          {mode === "numero" ? (
            <>
              <input ref={numRef} className="input w-40" placeholder="Nº (ex.: SVP 123)" value={number} onChange={(e) => setNumber(e.target.value)} />
              <div className="relative min-w-[200px] flex-1">
                <input className="input w-full" placeholder="Coleção ou sigla (opcional: SV2P, 151…)" value={setQuery} onChange={(e) => { setSetQuery(e.target.value); setSetId(""); }} />
                {setMatches.length > 0 && (
                  <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-white shadow-lg">
                    {setMatches.map((s) => (
                      <li key={s.id}>
                        <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100" onClick={() => { setSetId(s.id); setSetQuery(s.name); numRef.current?.focus(); }}>
                          {s.name} {s.code && <span className="text-xs text-slate-500">({s.code})</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button className="btn-primary" disabled={pending || !number.trim()}>{pending ? "…" : "Buscar"}</button>
            </>
          ) : (
            <>
              <input className="input min-w-[220px] flex-1" placeholder="Nome da carta (ex.: Charizard)" value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn-primary" disabled={pending || name.trim().length < 2}>{pending ? "…" : "Buscar"}</button>
            </>
          )}
        </form>
        {mode === "numero" && <p className="text-xs text-slate-500">Digite o número impresso na carta (ex.: 078/071) — de preferência com a sigla da coleção na frente (ex.: SVP 123, M4 094/083). Vale para cartas em qualquer idioma: inglês, português, japonês 🇯🇵, coreano 🇰🇷, chinês 🇹🇼🇨🇳, indonésio e tailandês. Para achar na hora, escreva também a sigla da coleção que vem impressa ao lado do número (ex.: SV2P). A coleção fica escolhida e você segue digitando só os números (Enter busca).</p>}
        {msg && <p className="text-sm">{msg}</p>}
        <div className="text-sm">
          <button type="button" className="text-brand underline" onClick={() => { setManual((v) => !v); setMSet(setId ? "" : setQuery); setMNum(number); }}>
            Não achou sua carta? Cadastrar manualmente
          </button>
          {manual && (
            <div className="mt-2 space-y-2 rounded-lg border p-3">
              <p className="text-xs text-slate-500">Para cartas que a busca não encontra (ex.: coleções chinesas CSV1C, CSV3C…). Não sabe o nome do Pokémon em inglês? Toque nele na Pokédex abaixo e use “Cadastrar manual”. O site procura a carta na MYP Cards para usar a foto real; se não achar, usa a arte do Pokémon. Conta na Pokédex do mesmo jeito.</p>
              <div className="flex flex-wrap gap-2">
                <input className="input min-w-[180px] flex-1" list="dex-names" placeholder="Pokémon (ex.: Tinkatink)" value={mPoke} onChange={(e) => setMPoke(e.target.value)} />
                <input className="input w-32" placeholder="Sigla (ex.: CSV1C)" value={mSet} onChange={(e) => setMSet(e.target.value)} />
                <input className="input w-32" placeholder="Nº (ex.: 133/127)" value={mNum} onChange={(e) => setMNum(e.target.value)} />
                <button type="button" className="btn-primary" disabled={pending} onClick={addManual}>Adicionar</button>
              </div>
              <datalist id="dex-names">{(NAMES as string[]).map((n) => <option key={n} value={n} />)}</datalist>
            </div>
          )}
        </div>
        {found.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {found.map((c) => (
              <div key={c.cardId} className="flex gap-3 rounded-lg border p-2">
                {c.image ? <img src={c.image} alt={c.name} loading="lazy" className="w-24 rounded" /> : <div className="flex w-24 items-center justify-center rounded bg-slate-100 text-2xl">🃏</div>}
                <div className="flex flex-1 flex-col gap-1">
                  <p className="font-bold leading-tight">{c.name}</p>
                  <p className="text-xs text-slate-500">{setName_.get(c.setId) ?? editions[c.setId] ?? c.setId.replace(/^(man|myp)-/, "")} · {c.number}</p>
                  {status(c)}
                  <button type="button" autoFocus={found.length === 1} className="btn-primary mt-auto" disabled={pending} onClick={() => bump(c, 1)}>Adicionar à Pokédex</button>
                  {dexFromName(c.name, aliases).some((d) => picks[d] && picks[d].cardId !== c.cardId) && (
                    <button type="button" className="btn-outline text-sm" disabled={pending} onClick={() => { const ds = dexFromName(c.name, aliases); if (!qtyOf(c.cardId)) bump(c, 1); ds.forEach((d) => choose(d, c)); setMsg(`✅ Agora ${c.name} é a carta de ${ds.map((d) => (NAMES as string[])[d - 1]).join(" e ")} na Pokédex.`); }}>Usar esta na Pokédex</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-xl font-bold">
            {GENS[gen][0] === "Todas" ? "Pokédex completa" : GENS[gen][0]}{" "}
            <span className="text-brand">{haveInRange}/{range.length}</span>{" "}
            <span className="text-sm font-normal text-slate-500">({Math.round((haveInRange / range.length) * 100)}%)</span>
          </h2>
          <div className="flex gap-1 text-sm">
            {(["todos", "tenho", "faltam"] as const).map((s) => (
              <button key={s} type="button" onClick={() => setShow(s)} className={`rounded-full px-3 py-1 ${show === s ? "bg-brand text-white" : "bg-slate-100"}`}>
                {s === "todos" ? "Todos" : s === "tenho" ? "Tenho" : "Faltam"}
              </button>
            ))}
          </div>
        </div>
        {logged && canFill > 0 && (
          <button type="button" className="btn-outline w-full text-sm" disabled={pending} onClick={fillFromCollection}>
            📦 Preencher {canFill} Pokémon com cartas da minha coleção
          </button>
        )}
        <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-gradient-to-r from-brand-amber to-brand" style={{ width: `${(haveInRange / range.length) * 100}%` }} /></div>
        <div className="flex flex-wrap gap-1 text-xs">
          {GENS.map(([g], i) => (
            <button key={g} type="button" onClick={() => setGen(i)} className={`rounded-full px-3 py-1 ${gen === i ? "bg-slate-800 text-white" : "bg-slate-100"}`}>{g}</button>
          ))}
        </div>
        <input className="input" placeholder="🔎 Buscar Pokémon pelo nome ou número" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
          {shown.map((d) => {
            const n = byDex.get(d)?.length ?? 0;
            const pk = picks[d];
            return (
              <button key={d} type="button" onClick={() => setOpen(d)} className={`relative flex flex-col items-center rounded-lg border p-1 text-center ${pk ? "border-brand bg-brand/15" : "bg-slate-50"}`}>
                {!pk && n > 0 && <span className="absolute right-1 top-1 rounded-full bg-slate-600 px-1.5 text-[10px] font-bold text-white" title="Cartas na coleção">📦{n}</span>}
                {pk ? (
                  pk.image ? <img src={pk.image} alt={pk.name} loading="lazy" className="aspect-[63/88] w-full rounded object-cover" /> : <img src={sprite(d)} alt="" loading="lazy" width={72} height={72} />
                ) : (
                  <img src={sprite(d)} alt="" loading="lazy" width={72} height={72} className="opacity-30 grayscale" />
                )}
                <span className="text-[10px] text-slate-500">#{pad(d)}</span>
                <span className="w-full truncate text-xs font-semibold">{(NAMES as string[])[d - 1]}</span>
              </button>
            );
          })}
        </div>
        {!shown.length && <p className="text-center text-sm text-slate-500">Nenhum Pokémon aqui.</p>}
      </section>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(null)}>
          <div className="card max-h-[85vh] w-full max-w-lg space-y-3 overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              {picks[open]?.image ? <img src={picks[open].image} alt="" className="w-20 rounded" /> : <img src={sprite(open)} alt="" width={72} height={72} />}
              <div className="flex-1">
                <p className="text-xs text-slate-500">#{pad(open)}</p>
                <p className="text-xl font-black">{(NAMES as string[])[open - 1]}</p>
                <p className="text-sm">{picks[open] ? `✅ Na Pokédex: ${picks[open].name} · ${picks[open].number}` : "Ainda falta na sua Pokédex"}</p>
                <p className="text-xs text-slate-500">{openCards.length ? `📦 ${openCards.length} carta(s) dele na sua coleção` : "Nenhuma carta dele na coleção"}</p>
              </div>
              <button type="button" className="text-2xl text-slate-400" onClick={() => setOpen(null)} aria-label="Fechar">×</button>
            </div>
            {openCards.map((e) => (
              <div key={e.cardId} className="flex items-center gap-3 rounded-lg border p-2">
                {e.image ? <img src={e.image} alt="" loading="lazy" className="w-14 rounded" /> : <span className="text-2xl">🃏</span>}
                <div className="flex-1 text-sm">
                  <p className="font-semibold">{e.name}</p>
                  <p className="text-xs text-slate-500">{setName_.get(e.setId) ?? editions[e.setId] ?? e.setId.replace(/^(man|myp)-/, "")} · {e.number}</p>
                </div>
                {picks[open]?.cardId === e.cardId ? (
                  <span className="text-xs font-semibold text-green-600">✓ Na Pokédex</span>
                ) : (
                  <button type="button" className="rounded-full bg-brand px-2 py-1 text-xs font-semibold text-white" disabled={pending} onClick={() => choose(open, e)}>Usar na Pokédex</button>
                )}
                <div className="flex items-center gap-1">
                  <button type="button" className="h-8 w-8 rounded-full bg-slate-100" disabled={pending} onClick={() => bump(e, -1)} aria-label="Tirar uma">−</button>
                  <span className="w-6 text-center font-bold">{e.qty}</span>
                  <button type="button" className="h-8 w-8 rounded-full bg-slate-100" disabled={pending} onClick={() => bump(e, 1)} aria-label="Somar uma">+</button>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {picks[open] && <button type="button" className="btn-outline" disabled={pending} onClick={() => choose(open, null)}>Tirar da Pokédex</button>}
              <button type="button" className="btn-outline" onClick={() => { setMode("nome"); setName((NAMES as string[])[open - 1]); setOpen(null); setFound([]); window.scrollTo({ top: 0, behavior: "smooth" }); }}>➕ Cadastrar carta dele</button>
              <button type="button" className="btn-outline" onClick={() => { setMode("numero"); setManual(true); setMPoke((NAMES as string[])[open - 1]); setMSet(""); setMNum(""); setOpen(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}>✍️ Cadastrar manual (carta chinesa etc.)</button>
              <Link href={`/catalogo?tipo=cartas&q=${encodeURIComponent((NAMES as string[])[open - 1])}`} className="btn-primary">🛒 Ver na loja</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
