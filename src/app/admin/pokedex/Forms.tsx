"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addExternalAction, deliverPrizesAction, recomputeAction, saveAliasAction, saveDexEventAction, type EventInput } from "./actions";

export function EventForm({ initial }: { initial: EventInput }) {
  const [x, setX] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => setX({ ...x, [k]: v });
  return (
    <section className="card space-y-3 p-4 text-sm">
      <p className="font-bold">{x.id ? "✏️ Editar evento" : "➕ Novo evento"}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_140px_90px_90px]">
        <input className="input" placeholder="Nome do evento" value={x.title} onChange={(e) => set("title", e.target.value)} />
        <input className="input" placeholder="Região" value={x.region} onChange={(e) => set("region", e.target.value)} />
        <input className="input" type="number" title="Do nº" value={x.dexFrom} onChange={(e) => set("dexFrom", Number(e.target.value))} />
        <input className="input" type="number" title="Até o nº" value={x.dexTo} onChange={(e) => set("dexTo", Number(e.target.value))} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span>Começa</span><input type="date" className="input w-auto" value={x.startDate} onChange={(e) => set("startDate", e.target.value)} /><input type="time" className="input w-auto" value={x.startTime} onChange={(e) => set("startTime", e.target.value)} />
        <span>Termina</span><input type="date" className="input w-auto" value={x.endDate} onChange={(e) => set("endDate", e.target.value)} /><input type="time" className="input w-auto" value={x.endTime} onChange={(e) => set("endTime", e.target.value)} />
      </div>
      <div className="space-y-1">
        <p className="font-semibold">🏆 Prêmios do ranking</p>
        {x.prizes.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2"><span className="w-8 font-bold">{p.place}º</span>
            <input className="input min-w-[200px] flex-1" placeholder="Texto do prêmio" value={p.text} onChange={(e) => set("prizes", x.prizes.map((q, k) => (k === i ? { ...q, text: e.target.value } : q)))} />
            <label className="flex items-center gap-1 text-xs">💰 R$<input className="input w-24 !py-1" inputMode="decimal" value={p.creditCents ? String(p.creditCents / 100) : ""} onChange={(e) => set("prizes", x.prizes.map((q, k) => (k === i ? { ...q, creditCents: Math.round(Number(e.target.value.replace(",", ".")) * 100) || 0 } : q)))} /></label>
            <label className="flex items-center gap-1 text-xs">🚚<input className="input w-14 !py-1" type="number" min={0} value={p.frete ?? 0} onChange={(e) => set("prizes", x.prizes.map((q, k) => (k === i ? { ...q, frete: Number(e.target.value) || 0 } : q)))} /> frete(s)</label>
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <p className="font-semibold">🏅 Medalhas (pontos)</p>
        <div className="flex flex-wrap gap-2">
          {x.medals.map((m, i) => (
            <label key={i} className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1">{m.pct}% →
              <input className="w-20 bg-transparent text-right font-bold outline-none" type="number" value={m.points} onChange={(e) => set("medals", x.medals.map((q, k) => (k === i ? { ...q, points: Number(e.target.value) } : q)))} /> pts
            </label>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={x.public} onChange={(e) => set("public", e.target.checked)} /> <b>Público</b> — desmarcado = modo teste (só admins veem a página /pokedex; a contagem acontece igual)</label>
      <button className="btn-primary" disabled={pending} onClick={() => start(async () => { const r = await saveDexEventAction(x); setMsg(r.error ?? r.ok ?? ""); if (r.id && !x.id) setX({ ...x, id: r.id }); router.refresh(); })}>Salvar evento</button>
      {msg && <span className={`ml-2 ${msg.startsWith("✔") ? "text-green-300" : "text-red-300"}`}>{msg}</span>}
    </section>
  );
}

export function RecomputeButton({ id }: { id: string }) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button className="btn-outline" disabled={pending} onClick={() => start(async () => { const r = await recomputeAction(id); setMsg(r.ok); router.refresh(); })}>{pending ? "Recalculando…" : "🔄 Recalcular agora"}</button>
      {msg && <span className="text-sm text-green-300">{msg}</span>}
    </span>
  );
}

export function AliasRow({ name, times }: { name: string; times: number }) {
  const [v, setV] = useState("");
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (done) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-1.5 text-sm">
      <span className="flex-1">{name} <span className="text-xs text-slate-500">×{times}</span></span>
      <input className="input w-36 !py-1" placeholder="nº (ex.: 6) ou 0" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn-outline px-2 py-1 text-xs" disabled={pending || !v.trim()} onClick={() => start(async () => { await saveAliasAction(name, v); setDone(true); router.refresh(); })}>Salvar</button>
    </div>
  );
}

export function ExternalForm() {
  const [f, setF] = useState({ phone: "", name: "", source: "LEILOMANIA", cards: "", date: "" });
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className="card space-y-2 p-4 text-sm">
      <p className="font-bold">🛒 Lançar compra de fora (conta na Pokédex)</p>
      <p className="text-xs text-slate-500">Para compras na Leilomania, na Cartinha.gg ou em outro lugar, que o site não vê sozinho.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <input className="input" placeholder="WhatsApp do cliente (DDD + número)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <input className="input" placeholder="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <select className="input" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>
          <option value="LEILOMANIA">Leilomania</option><option value="CARTINHA">Cartinha.gg</option><option value="OUTRO">Outro</option>
        </select>
      </div>
      <textarea className="input" rows={4} placeholder={"Cartas compradas (uma por linha)\nCharizard ex\nPikachu\nMewtwo V"} value={f.cards} onChange={(e) => setF({ ...f, cards: e.target.value })} />
      <label className="flex items-center gap-2 text-xs text-slate-400">Data da compra <input type="date" className="input w-auto !py-1" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /> (vazio = hoje)</label>
      <button className="btn-primary" disabled={pending} onClick={() => start(async () => { const r = await addExternalAction(f); setMsg(r.error ?? r.ok ?? ""); if (r.ok) setF({ ...f, cards: "" }); })}>Lançar</button>
      {msg && <p className={msg.startsWith("✔") ? "text-green-300" : "text-red-300"}>{msg}</p>}
    </section>
  );
}

export function DeliverButton({ id, done }: { id: string; done: boolean }) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button className="btn-primary" disabled={pending} onClick={() => confirm(done ? "Os prêmios já foram entregues. Rodar de novo só entrega o que faltar (não duplica). Continuar?" : "Entregar os prêmios agora para o top 3 do ranking? O crédito e os fretes vão direto para a carteira e o grupo é avisado.") && start(async () => { const r = await deliverPrizesAction(id); setMsg(r.error ?? r.ok ?? ""); router.refresh(); })}>
        🏁 Entregar prêmios
      </button>
      {msg && <span className={`text-sm ${msg.startsWith("✔") ? "text-green-300" : "text-red-300"}`}>{msg}</span>}
    </span>
  );
}
