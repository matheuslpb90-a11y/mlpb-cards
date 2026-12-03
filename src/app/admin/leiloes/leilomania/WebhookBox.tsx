"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { newLmHookKeyAction, saveLmHookPrefsAction } from "./actions";

type Props = { url: string; apiKey: string; types: string[]; tagEveryone: boolean; lastAt: string; options: { key: string; label: string }[] };

export function WebhookBox({ url, apiKey, types, tagEveryone, lastAt, options }: Props) {
  const [sel, setSel] = useState<string[]>(types);
  const [tag, setTag] = useState(tagEveryone);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const copy = async (t: string, what: string) => {
    try { await navigator.clipboard.writeText(t); setMsg(`📋 ${what} copiado!`); } catch { prompt(`Copie ${what}:`, t); }
  };
  return (
    <section className="card space-y-3 p-4 text-sm">
      <p className="text-base font-bold">🔔 Avisos da Leilomania no grupo (lances, arremates, início)</p>
      <p className="text-slate-500">Passe o <b>endereço</b> e a <b>chave</b> abaixo para a Leilomania. A cada lance, arremate ou início de leilão eles mandam a mensagem pronta e o bot repassa no grupo.</p>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-slate-400">Endereço</span>
          <code className="flex-1 break-all rounded bg-black/40 px-2 py-1">{url}</code>
          <button type="button" className="btn-outline px-3 py-1" onClick={() => copy(url, "Endereço")}>Copiar</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-slate-400">Chave</span>
          {apiKey ? (
            <>
              <code className="flex-1 break-all rounded bg-black/40 px-2 py-1">{show ? apiKey : "••••••••••••••••"}</code>
              <button type="button" className="btn-outline px-3 py-1" onClick={() => setShow(!show)}>{show ? "Esconder" : "Mostrar"}</button>
              <button type="button" className="btn-outline px-3 py-1" onClick={() => copy(apiKey, "Chave")}>Copiar</button>
            </>
          ) : <span className="flex-1 text-amber-300">Nenhuma chave ainda — clique em “Gerar chave”.</span>}
          <button type="button" className="btn-outline px-3 py-1" disabled={pending}
            onClick={() => (!apiKey || confirm("Gerar uma chave nova? A antiga para de funcionar e você precisa mandar a nova para a Leilomania.")) && start(async () => { await newLmHookKeyAction(); setShow(true); router.refresh(); })}>
            {apiKey ? "Trocar chave" : "Gerar chave"}
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <p className="font-semibold">O que repassar no grupo</p>
        {options.map((o) => (
          <label key={o.key} className="flex items-center gap-2">
            <input type="checkbox" checked={sel.includes(o.key)} onChange={(e) => setSel(e.target.checked ? [...sel, o.key] : sel.filter((x) => x !== o.key))} /> {o.label}
          </label>
        ))}
        <label className="flex items-center gap-2 pt-1">
          <input type="checkbox" checked={tag} onChange={(e) => setTag(e.target.checked)} /> 📣 Marcar todos (sem mostrar os @) quando o leilão COMEÇA e quando TERMINA. Os lembretes (começa/termina em 15, 10 e 5 min) e os lances aparecem sem marcar ninguém.
        </label>
        <button type="button" className="btn-primary mt-2" disabled={pending} onClick={() => start(async () => { await saveLmHookPrefsAction(sel, tag); setMsg("✔ Salvo"); router.refresh(); })}>Salvar escolhas</button>
      </div>
      <p className="text-xs text-slate-500">{lastAt ? `Último aviso recebido: ${lastAt}` : "Nenhum aviso recebido ainda."}</p>
      {msg && <p className="text-green-300">{msg}</p>}
    </section>
  );
}
