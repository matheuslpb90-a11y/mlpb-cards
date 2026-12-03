"use client";

/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CONDITIONS, FINISHES, LANGUAGES } from "@/lib/catalog";
import { mypMarketAction, saveItemAction, searchStockAction, type ItemInput } from "../actions";
import { ligaUrl } from "@/lib/price-links";

const STEPS = [8000, 9000, 10000, 11500, 13000];
const ladder = (m: number) => STEPS.map((bp) => Math.floor((Math.round(m) * bp + 5000) / 10000));
const toBRL = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const cents = (s: string) => Math.round(Number(s.replace(/\./g, "").replace(",", ".")) * 100) || 0;
const LABELS = ["Inicial (−20%)", "−10%", "Mercado", "+15%", "Comprar agora (+30%)"];

const EMPTY: ItemInput = { name: "", setName: "", number: "", condition: "NM", language: "Português", finish: "Normal", firstEdition: false, note: "", images: [], marketCents: 0, marketSource: "", marketUrl: "", ligaCents: null, prices: [] };

export function ItemEditor({ auctionId, initial, onDone }: { auctionId: string; initial?: ItemInput; onDone?: () => void }) {
  const [x, setX] = useState<ItemInput>(initial ?? EMPTY);
  const [priceTxt, setPriceTxt] = useState<string[]>((initial?.prices?.length ? initial.prices : []).map(toBRL));
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Awaited<ReturnType<typeof searchStockAction>>>([]);
  const [msg, setMsg] = useState("");
  const [mypInfo, setMypInfo] = useState(initial?.marketUrl ? { url: initial.marketUrl, label: "carta na MYP" } : null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof ItemInput>(k: K, v: ItemInput[K]) => setX((p) => ({ ...p, [k]: v }));
  const setMarket = (m: number, source: string) => {
    setX((p) => ({ ...p, marketCents: m, marketSource: source }));
    setPriceTxt(ladder(m).map(toBRL));
  };

  const pick = (c: (typeof found)[number]) => {
    setX((p) => ({ ...p, cardId: c.id, name: c.name, setName: c.setName, number: c.number, condition: c.condition, language: c.language, finish: c.finish, images: c.imageUrl ? [c.imageUrl] : p.images }));
    setFound([]);
    setQ("");
    fetchMyp(c.name, c.number, c.language, c.finish);
  };
  const fetchMyp = (name = x.name, number = x.number, lang = x.language, finish = x.finish) =>
    start(async () => {
      setMsg("Buscando na MYP…");
      const r = await mypMarketAction(name, number, lang, finish);
      if ("error" in r && r.error) return setMsg(r.error);
      if ("cents" in r && r.cents) {
        setMarket(r.cents, "myp");
        setX((p) => ({ ...p, marketUrl: r.url ?? "", images: p.images.length ? p.images : r.image ? [r.image] : [] }));
        setMypInfo({ url: r.url ?? "", label: r.label ?? "carta na MYP" });
        setMsg("");
      }
    });

  const save = () =>
    start(async () => {
      const prices = priceTxt.length === 5 ? priceTxt.map(cents) : ladder(x.marketCents);
      const r = await saveItemAction(auctionId, { ...x, prices });
      if ("error" in r && r.error) return setMsg(r.error);
      setMsg("");
      if (!initial) { setX(EMPTY); setPriceTxt([]); setMypInfo(null); }
      onDone?.();
      router.refresh();
    });

  const sel = "input !py-1.5 text-sm";
  return (
    <div className="card space-y-3 border-brand/40 p-4 text-sm">
      {!initial && (
        <div className="relative">
          <input className="input" placeholder="🔎 Buscar carta no seu estoque (nome, número ou coleção)…" value={q}
            onChange={(e) => { setQ(e.target.value); if (e.target.value.length >= 2) start(async () => setFound(await searchStockAction(e.target.value))); else setFound([]); }} />
          {found.length > 0 && (
            <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border bg-black">
              {found.map((c) => (
                <button key={c.id} type="button" onClick={() => pick(c)} className="flex w-full items-center gap-2 p-2 text-left hover:bg-white/10">
                  {c.imageUrl && <img src={c.imageUrl} alt="" className="h-10 w-7 rounded object-cover" />}
                  <span className="flex-1">{c.name} <span className="text-slate-400">· {c.setName} {c.number} · {c.condition} · {c.language} · {c.finish}</span></span>
                  <span className="text-xs text-slate-500">estoque {c.stock}</span>
                </button>
              ))}
            </div>
          )}
          <p className="mt-1 text-xs text-slate-500">Ou preencha à mão abaixo (carta fora do estoque).</p>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-3">
        <input className={sel} placeholder="Nome da carta *" value={x.name} onChange={(e) => set("name", e.target.value)} />
        <input className={sel} placeholder="Coleção" value={x.setName} onChange={(e) => set("setName", e.target.value)} />
        <input className={sel} placeholder="Número (ex.: 4/102)" value={x.number} onChange={(e) => set("number", e.target.value)} />
        <select className={sel} value={x.condition} onChange={(e) => set("condition", e.target.value)}>{CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        <select className={sel} value={x.language} onChange={(e) => set("language", e.target.value)}>{LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.flag} {l.value}</option>)}</select>
        <select className={sel} value={x.finish} onChange={(e) => set("finish", e.target.value)}>{FINISHES.map((f) => <option key={f}>{f}</option>)}</select>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1"><input type="checkbox" checked={x.firstEdition} onChange={(e) => set("firstEdition", e.target.checked)} /> 1ª edição</label>
        <input className={`${sel} flex-1`} placeholder="Observações (opcional)" value={x.note} onChange={(e) => set("note", e.target.value)} />
      </div>
      <input className={sel} placeholder="Links das fotos (separe com espaço) — a 1ª é a capa" value={x.images.join(" ")} onChange={(e) => set("images", e.target.value.split(/\s+/).filter(Boolean))} />

      <div className="space-y-2 rounded-lg bg-black/30 p-3">
        <p className="font-semibold">💲 Valor de mercado</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-outline" disabled={pending || !x.name} onClick={() => fetchMyp()}>Buscar na MYP</button>
          {mypInfo?.url && <a href={mypInfo.url} target="_blank" rel="noreferrer" className="text-brand underline">ver {mypInfo.label} ↗</a>}
          {x.name && <a href={ligaUrl(x.name, x.number)} target="_blank" rel="noreferrer" className="text-slate-300 underline">ver na Liga ↗</a>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="space-y-1"><span className="text-xs text-slate-400">Mercado usado (R$)</span>
            <input className={sel} inputMode="decimal" value={x.marketCents ? toBRL(x.marketCents) : ""} onChange={(e) => setMarket(cents(e.target.value), "manual")} />
          </label>
          <label className="space-y-1"><span className="text-xs text-slate-400">Valor na Liga (R$, à mão — opcional)</span>
            <span className="flex gap-1">
              <input className={sel} inputMode="decimal" value={x.ligaCents ? toBRL(x.ligaCents) : ""} onChange={(e) => set("ligaCents", cents(e.target.value) || null)} />
              {x.ligaCents ? <button type="button" className="btn-outline px-2 text-xs" onClick={() => setMarket(x.ligaCents!, "liga")}>usar</button> : null}
            </span>
          </label>
        </div>
        <p className="text-xs text-slate-500">Fonte: <b>{x.marketSource === "myp" ? "MYP" : x.marketSource === "liga" ? "Liga" : x.marketSource ? "digitado" : "—"}</b>. Os 5 valores ficam “congelados” quando o leilão abre.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {LABELS.map((l, i) => (
            <label key={l} className="space-y-1"><span className="text-[11px] text-slate-400">{l}</span>
              <input className={`${sel} font-bold ${i === 4 ? "text-brand" : ""}`} inputMode="decimal" value={priceTxt[i] ?? ""} onChange={(e) => { const n = [...(priceTxt.length === 5 ? priceTxt : ladder(x.marketCents).map(toBRL))]; n[i] = e.target.value; setPriceTxt(n); }} />
            </label>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={save}>{initial ? "Salvar carta" : "Adicionar carta ao leilão"}</button>
        {onDone && <button type="button" className="btn-outline" onClick={onDone}>Fechar</button>}
      </div>
      {msg && <p className="text-amber-300">{msg}</p>}
    </div>
  );
}
