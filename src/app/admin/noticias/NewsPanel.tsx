"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { postNewsNowAction, previewNewsAction, saveNewsConfigAction } from "./actions";

type Config = { on: boolean; hours: number[]; perPost: number };
const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 7h às 22h

export function NewsPanel({ config }: { config: Config }) {
  const [on, setOn] = useState(config.on);
  const [hours, setHours] = useState<number[]>(config.hours);
  const [perPost, setPerPost] = useState(config.perPost);
  const [msg, setMsg] = useState("");
  const [preview, setPreview] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  const toggleHour = (h: number) => setHours((x) => (x.includes(h) ? x.filter((y) => y !== h) : [...x, h].sort((a, b) => a - b)));

  return (
    <div className="space-y-4">
      <section className="card space-y-4 p-4 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 font-semibold">Postar notícias automaticamente</p>
          <button type="button" onClick={() => setOn(!on)} className={`rounded-full px-4 py-2 font-bold ${on ? "bg-green-600 text-white" : "border border-slate-500 text-slate-300"}`}>
            {on ? "✅ Ligado" : "Desligado"}
          </button>
        </div>
        <div>
          <p className="mb-2 font-semibold">Horários (Brasília)</p>
          <div className="flex flex-wrap gap-2">
            {HOURS.map((h) => (
              <button key={h} type="button" onClick={() => toggleHour(h)}
                className={`rounded-lg px-3 py-1 ${hours.includes(h) ? "bg-blue-600 text-white" : "border border-slate-600 text-slate-300"}`}>
                {h}h
              </button>
            ))}
          </div>
          <p className="mt-1 text-slate-500">Se não houver nada novo e importante no horário, o bot não posta nada.</p>
        </div>
        <label className="block">
          <span className="font-semibold">Máximo de notícias por postagem</span>
          <select value={perPost} onChange={(e) => setPerPost(Number(e.target.value))} className="input ml-2 w-20">
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} className="btn-primary"
            onClick={() => start(async () => {
              if (on && !hours.length) { setMsg("Escolha pelo menos um horário."); return; }
              const r = await saveNewsConfigAction(on, hours, perPost);
              setMsg(r.ok);
              router.refresh();
            })}>
            Salvar
          </button>
          <button type="button" disabled={pending} className="rounded-lg border border-slate-500 px-4 py-2"
            onClick={() => start(async () => {
              setMsg("Buscando notícias…");
              const r = await previewNewsAction(perPost);
              setPreview(r.text);
              setMsg(r.text ? `Prévia (nada foi enviado) — ${r.candidates} manchetes novas encontradas.` : `Nenhuma notícia nova e relevante agora (${r.candidates} manchetes novas).${r.error ? ` Erro na tradução: ${r.error}` : ""}`);
            })}>
            👀 Ver prévia
          </button>
          <button type="button" disabled={pending} className="rounded-lg border border-green-600 px-4 py-2 text-green-300"
            onClick={() => start(async () => {
              if (!confirm("Postar as notícias no grupo agora?")) return;
              setMsg("Postando…");
              const r = await postNewsNowAction(perPost);
              setPreview(r.text ?? "");
              setMsg(r.posted ? `✅ ${r.posted} notícia(s) postada(s) no grupo.` : `Nada postado: ${r.error ?? "nenhuma notícia nova e relevante agora."}`);
              router.refresh();
            })}>
            📣 Postar agora
          </button>
        </div>
        {msg && <p className="text-slate-300">{msg}</p>}
      </section>
      {preview && <pre className="card whitespace-pre-wrap p-4 text-sm">{preview}</pre>}
    </div>
  );
}
