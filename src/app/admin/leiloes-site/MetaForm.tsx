"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createWebAuctionAction, updateWebAuctionAction, type MetaInput } from "./actions";

const DURATIONS = [
  { h: 1, l: "1 h" }, { h: 6, l: "6 h" }, { h: 12, l: "12 h" }, { h: 24, l: "1 dia" }, { h: 48, l: "2 dias" }, { h: 72, l: "3 dias" }, { h: 168, l: "7 dias" },
];
const brt = (date: string, time: string) => new Date(`${date}T${time || "00:00"}:00-03:00`);
const fmt = (d: Date) => (isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }));

export function MetaForm({ id, initial, locked }: { id?: string; initial: MetaInput; locked?: boolean }) {
  const [m, setM] = useState<MetaInput>(initial);
  const [custom, setCustom] = useState(!initial.durationHours);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof MetaInput>(k: K, v: MetaInput[K]) => setM({ ...m, [k]: v });

  const preview = useMemo(() => {
    const opens = m.startNow ? new Date() : brt(m.startDate, m.startTime);
    const ends = !custom && m.durationHours ? new Date(opens.getTime() + m.durationHours * 3600_000) : brt(m.endDate, m.endTime);
    return `Abre ${m.startNow ? "ao publicar" : fmt(opens)} e encerra ${fmt(ends)}`;
  }, [m, custom]);

  const save = () =>
    start(async () => {
      const payload = { ...m, durationHours: custom ? null : m.durationHours };
      const r = id ? await updateWebAuctionAction(id, payload) : await createWebAuctionAction(payload);
      if ("error" in r && r.error) return setMsg(r.error);
      setMsg("✔ Salvo");
      if (!id && "id" in r && r.id) router.push(`/admin/leiloes-site/${r.id}`);
      else router.refresh();
    });

  const H = ({ icon, t }: { icon: string; t: string }) => (
    <p className="flex items-center gap-2 text-sm font-black tracking-wide"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-red-600 text-white">{icon}</span>{t}</p>
  );
  // ⚡ início rápido: abre daqui a 5 minutos
  const quick = () => {
    const d = new Date(Date.now() + 5 * 60_000 - 3 * 3600_000).toISOString();
    setM({ ...m, startNow: false, startDate: d.slice(0, 10), startTime: d.slice(11, 16) });
  };

  return (
    <fieldset disabled={locked} className="space-y-4 text-sm disabled:opacity-60">
      <section className="card space-y-3 p-4">
        <H icon="ⓘ" t="INFORMAÇÕES BÁSICAS" />
        <input className="input" maxLength={200} placeholder="Nome do leilão" value={m.title} onChange={(e) => set("title", e.target.value)} />
        <textarea className="input" maxLength={1000} rows={3} placeholder="Descrição (opcional) — ex.: pagamento até sexta, envio acumulado…" value={m.description} onChange={(e) => set("description", e.target.value)} />
        <input className="input" placeholder="Link da imagem de capa (opcional)" value={m.coverUrl} onChange={(e) => set("coverUrl", e.target.value)} />
      </section>
      <section className="card space-y-3 p-4">
        <H icon="🕒" t="CRONOGRAMA" />
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1"><input type="radio" checked={m.startNow} onChange={() => set("startNow", true)} /> Abrir ao publicar</label>
          <label className="flex items-center gap-1"><input type="radio" checked={!m.startNow} onChange={() => set("startNow", false)} /> Horário de início:</label>
          <input type="date" className="input w-auto" value={m.startDate} onChange={(e) => setM({ ...m, startNow: false, startDate: e.target.value })} />
          <input type="time" className="input w-auto" value={m.startTime} onChange={(e) => setM({ ...m, startNow: false, startTime: e.target.value })} />
        </div>
        <button type="button" onClick={quick} className="w-full rounded-xl border border-orange-700 bg-gradient-to-r from-orange-950 to-red-950 py-2.5 font-bold text-orange-300">🚀 INÍCIO RÁPIDO (5 MIN)</button>
        <p className="font-semibold">Duração</p>
        <div className="flex flex-wrap gap-2">
          {DURATIONS.map((d) => (
            <button key={d.h} type="button" onClick={() => { setCustom(false); set("durationHours", d.h); }}
              className={`rounded-full border px-3 py-1 ${!custom && m.durationHours === d.h ? "border-brand bg-brand font-bold text-black" : "border-slate-500"}`}>{d.l}</button>
          ))}
          <button type="button" onClick={() => setCustom(true)} className={`rounded-full border px-3 py-1 ${custom ? "border-brand bg-brand font-bold text-black" : "border-slate-500"}`}>Data de término</button>
        </div>
        {custom && (
          <div className="flex flex-wrap gap-2">
            <input type="date" className="input w-auto" value={m.endDate} onChange={(e) => set("endDate", e.target.value)} />
            <input type="time" className="input w-auto" value={m.endTime} onChange={(e) => set("endTime", e.target.value)} />
          </div>
        )}
        <p className="rounded bg-black/30 p-2 text-brand">🕒 {preview}</p>
        <button type="button" className="btn-primary" disabled={pending} onClick={save}>{id ? "Salvar informações e cronograma" : "Criar leilão (rascunho)"}</button>
        {msg && <p className={msg.startsWith("✔") ? "text-green-300" : "text-red-300"}>{msg}</p>}
      </section>
    </fieldset>
  );
}
