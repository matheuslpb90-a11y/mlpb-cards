"use client";

import { useState, useTransition } from "react";
import { saveGroupPrefsAction } from "./actions";
import type { GroupPrefs } from "@/lib/web-auction/outbox";

export function GroupPrefsBox({ initial, labels }: { initial: GroupPrefs; labels: Record<string, string> }) {
  const [p, setP] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className="card space-y-2 p-4 text-sm">
      <p className="font-bold">📣 Avisos no grupo do WhatsApp</p>
      {Object.entries(labels).map(([k, l]) => (
        <label key={k} className="flex items-center gap-2">
          <input type="checkbox" checked={p[k as keyof GroupPrefs] as boolean} onChange={(e) => setP({ ...p, [k]: e.target.checked })} /> {l}
        </label>
      ))}
      <label className="flex items-center gap-2 pt-1"><input type="checkbox" checked={p.tagAll} onChange={(e) => setP({ ...p, tagAll: e.target.checked })} /> Marcar todos (sem mostrar os @) quando o leilão ABRE e quando ENCERRA — os lances nunca marcam ninguém</label>
      <p className="text-xs text-slate-500">No privado (sempre que o cliente aceitar avisos): “te cobriram”, “você venceu — pague aqui”, lembrete de pagamento (24 h e 2 h antes), prazo vencido e carta da lista de desejos acabando.</p>
      <button type="button" className="btn-primary" disabled={pending} onClick={() => start(async () => { await saveGroupPrefsAction(p); setMsg("✔ Salvo"); })}>Salvar avisos</button>
      {msg && <span className="ml-2 text-green-300">{msg}</span>}
    </section>
  );
}
