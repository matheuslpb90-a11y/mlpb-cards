"use client";

import { useState, useTransition } from "react";
import { saveOwnerNotifyAction, testOwnerNotifyAction } from "./notify-actions";

type C = { whats: boolean; phone: string; mail: boolean; email: string };

export function OwnerNotifyBox({ initial, emailReady, botNumber }: { initial: C; emailReady: boolean; botNumber: string }) {
  const [c, setC] = useState<C>(initial);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok?: string; error?: string }>) => start(async () => { const r = await fn(); setMsg(r.error ?? r.ok ?? ""); });
  return (
    <section className="card space-y-3 p-4 text-sm">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)}>
        <span className="font-bold">🔔 Avisos de compra para você</span>
        <span className="text-slate-500">{[c.whats && "WhatsApp", c.mail && c.email && "e-mail"].filter(Boolean).join(" + ") || "desligados"}</span>
        <span className="ml-auto text-slate-400">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <>
          <p className="text-slate-500">Quando um pedido do site é <b>pago</b>, você recebe: “Fulano realizou uma compra no seu site”, com as cartas, o envio e o total. Vai no <b>privado</b>, nunca no grupo.</p>
          <label className="flex items-center gap-2"><input type="checkbox" checked={c.whats} onChange={(e) => setC({ ...c, whats: e.target.checked })} /> 📱 WhatsApp</label>
          {c.whats && (
            <div className="pl-6">
              <input className="input" inputMode="tel" placeholder={`Seu WhatsApp (vazio = o próprio número da loja, +${botNumber})`} value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} />
              <p className="mt-1 text-xs text-slate-500">Vazio: o aviso chega na conversa “Você” (mensagens para si mesmo) do número da loja. Para receber em outro celular, coloque o número dele.</p>
            </div>
          )}
          <label className="flex items-center gap-2"><input type="checkbox" checked={c.mail} onChange={(e) => setC({ ...c, mail: e.target.checked })} /> ✉️ E-mail</label>
          {c.mail && (
            <div className="space-y-1 pl-6">
              <input className="input" type="email" placeholder="seu e-mail pessoal" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />
              {!emailReady && <p className="text-xs text-amber-300">Para o e-mail funcionar, falta um passo: criar a chave do Resend (grátis) e colocar na Vercel como RESEND_API_KEY.</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={pending} onClick={() => run(() => saveOwnerNotifyAction(c))}>Salvar</button>
            <button type="button" className="btn-outline" disabled={pending} onClick={() => run(async () => {
              // salva o que está na tela antes de testar (senão o teste usa o número antigo)
              const saved = await saveOwnerNotifyAction(c);
              if (saved.error) return saved;
              return testOwnerNotifyAction();
            })}>Salvar e enviar teste</button>
          </div>
          {msg && <p className="text-green-300">{msg}</p>}
        </>
      )}
    </section>
  );
}
