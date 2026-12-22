"use client";

import { startTransition, useActionState, useState } from "react";
import { joinListAction } from "@/app/japao/actions";
import { JP_CONDITION_LABEL } from "@/lib/jp/format";
import { JpPhoto } from "./JpBits";

type Item = { id: string; name: string; photo: string; condition: string; quantity: number; selected: boolean };

export function JpShipForm({ listId, items, joined, mode: initialMode, isReceiver }: { listId: string; items: Item[]; joined: boolean; mode: "solo" | "criar" | "entrar"; isReceiver: boolean }) {
  const [state, action, pending] = useActionState(joinListAction, undefined);
  const [mode, setMode] = useState(initialMode);
  const [sel, setSel] = useState(() => new Set(items.filter((i) => i.selected).map((i) => i.id)));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-2">
    <form
      className="space-y-3"
      onSubmit={(e) => {
        // sem o reset automático do formulário: o que o cliente marcou continua marcado se der erro
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="listId" value={listId} />
      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
        {items.map((i) => (
          <label key={i.id} className="flex cursor-pointer items-center gap-3 p-2 text-sm">
            <input type="checkbox" name="items" value={i.id} checked={sel.has(i.id)} onChange={() => toggle(i.id)} className="h-5 w-5 accent-[#ff7a00]" />
            <JpPhoto src={i.photo} className="h-10 w-10" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{i.name}</span>
              <span className="text-xs text-slate-500">{JP_CONDITION_LABEL[i.condition]} · {i.quantity} carta(s)</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-slate-500">Itens não marcados continuam guardados no fornecedor para outra semana.</p>

      <fieldset className="space-y-2 text-sm">
        <legend className="mb-1 font-semibold">Como enviar?</legend>
        {(
          [
            ["solo", "Individual", "O pacote vai no seu nome, endereço e CPF."],
            ["criar", "Criar um grupo (eu sou o recebedor)", "O pacote vai no seu nome, endereço e CPF; você recebe um código para convidar outros clientes."],
            ["entrar", "Entrar no grupo de alguém", "Use o código de convite que o recebedor te passou."],
          ] as const
        ).map(([v, t, d]) => (
          <label key={v} className={`flex cursor-pointer gap-2 rounded-lg border p-2 ${mode === v ? "border-brand" : "border-slate-200"}`}>
            <input type="radio" name="mode" value={v} checked={mode === v} onChange={() => setMode(v)} className="mt-1 accent-[#ff7a00]" disabled={isReceiver && v !== "criar" && joined} />
            <span><span className="font-medium">{t}</span><br /><span className="text-xs text-slate-500">{d}</span></span>
          </label>
        ))}
        {mode === "entrar" && <input name="code" className="input uppercase" placeholder="Código de convite (ex.: A1B2C3)" maxLength={12} />}
        {mode !== "solo" && (
          <label className="flex gap-2 rounded-lg border border-amber-700 bg-amber-950/40 p-2 text-xs text-amber-100">
            <input type="checkbox" name="terms" className="mt-0.5 h-4 w-4 accent-[#ff7a00]" />
            <span>
              Aceito o termo de responsabilidade do envio em grupo: o pacote vai no nome, endereço e CPF do recebedor; a entrega dos itens entre os participantes é por conta
              de nós, participantes; e o imposto será cobrado no CPF do recebedor, que paga direto aos Correios.
            </span>
          </label>
        )}
      </fieldset>

      {state?.error && <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{state.error}</p>}
      {state?.ok && <p className="rounded bg-green-950/60 p-2 text-sm text-green-300">Inscrição salva ✓</p>}
      <button className="btn-primary" disabled={pending || sel.size === 0}>{pending ? "Salvando…" : joined ? `Atualizar inscrição (${sel.size})` : `Confirmar inscrição (${sel.size})`}</button>
    </form>
    {joined && (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
      >
        <input type="hidden" name="listId" value={listId} />
        <input type="hidden" name="cancel" value="1" />
        <button className="btn-outline" disabled={pending}>Cancelar inscrição</button>
      </form>
    )}
    </div>
  );
}
