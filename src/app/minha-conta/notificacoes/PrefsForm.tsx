"use client";

import { useState, useTransition } from "react";
import { NOTIFY_EVENTS, type NotifyPrefs } from "@/lib/notify-prefs";
import { saveNotifyPrefsAction } from "./actions";

export function PrefsForm({ initial, waOptIn }: { initial: NotifyPrefs; waOptIn: boolean }) {
  const [p, setP] = useState(initial);
  const [wa, setWa] = useState(waOptIn);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const toggle = (k: keyof NotifyPrefs, ch: "push" | "whats") => { setP({ ...p, [k]: { ...p[k], [ch]: !p[k][ch] } }); setMsg(""); };
  return (
    <div className="card overflow-hidden text-sm">
      <div className="grid grid-cols-[1fr_72px_72px] items-center gap-2 border-b border-slate-700 bg-black/40 px-3 py-2 text-xs font-bold text-slate-400">
        <span>Quero ser avisado quando…</span><span className="text-center">📱 Celular</span><span className="text-center">💬 WhatsApp</span>
      </div>
      {NOTIFY_EVENTS.map((e) => (
        <div key={e.key} className="grid grid-cols-[1fr_72px_72px] items-center gap-2 border-b border-slate-800 px-3 py-3">
          <span><b>{e.label}</b>{e.hint && <span className="block text-xs text-slate-500">{e.hint}</span>}</span>
          {(["push", "whats"] as const).map((ch) => (
            <label key={ch} className="flex justify-center">
              <input type="checkbox" className="h-6 w-6 accent-orange-500" disabled={ch === "whats" && !wa} checked={p[e.key][ch] && (ch === "push" || wa)} onChange={() => toggle(e.key, ch)} />
            </label>
          ))}
        </div>
      ))}
      <label className="flex items-center gap-3 px-3 py-3">
        <input type="checkbox" className="h-5 w-5 accent-orange-500" checked={wa} onChange={(e) => { setWa(e.target.checked); setMsg(""); }} />
        <span>💬 Receber avisos no meu WhatsApp <span className="block text-xs text-slate-500">Desmarcado: nenhum aviso de leilão vai para o seu WhatsApp (só no celular).</span></span>
      </label>
      <div className="flex items-center gap-3 px-3 pb-3">
        <button className="btn-primary" disabled={pending} onClick={() => start(async () => { const r = await saveNotifyPrefsAction(p, wa); setMsg(r.error ?? "✔ Preferências salvas"); })}>Salvar</button>
        {msg && <span className={msg.startsWith("✔") ? "text-green-300" : "text-red-300"}>{msg}</span>}
      </div>
    </div>
  );
}
