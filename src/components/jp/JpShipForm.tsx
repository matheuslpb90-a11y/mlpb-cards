"use client";

import { startTransition, useActionState, useState } from "react";
import { joinListAction } from "@/app/japao/actions";
import { JP_CONDITION_LABEL } from "@/lib/jp/format";
import { JpPhoto } from "./JpBits";

type Item = { id: string; name: string; photo: string; condition: string; quantity: number; selected: boolean };

export function JpShipForm({ listId, items, joined, shared: initialShared, delivery: initialDelivery, motoArea }: {
  listId: string;
  items: Item[];
  joined: boolean;
  shared: boolean;
  delivery: string;
  motoArea: string;
}) {
  const [state, action, pending] = useActionState(joinListAction, undefined);
  const [shared, setShared] = useState(initialShared);
  const [delivery, setDelivery] = useState(initialDelivery || "CORREIOS");
  const [sel, setSel] = useState(() => new Set(items.filter((i) => i.selected).map((i) => i.id)));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    // sem o reset automático do formulário: o que o cliente marcou continua marcado se der erro
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
  const opt = (on: boolean) => `flex cursor-pointer gap-2 rounded-lg border p-2 ${on ? "border-brand" : "border-slate-200"}`;

  return (
    <div className="space-y-2">
      <form className="space-y-3" onSubmit={submit}>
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
          <legend className="mb-1 font-semibold">Caixa</legend>
          <label className={opt(shared)}>
            <input type="radio" name="box" value="compartilhada" checked={shared} onChange={() => setShared(true)} className="mt-1 accent-[#ff7a00]" />
            <span><span className="font-medium">Caixa compartilhada (mais econômica)</span><br /><span className="text-xs text-slate-500">Seus itens vêm junto com os de outros clientes. O frete internacional é dividido pelo peso e o imposto pelo valor dos itens de cada um.</span></span>
          </label>
          <label className={opt(!shared)}>
            <input type="radio" name="box" value="exclusiva" checked={!shared} onChange={() => setShared(false)} className="mt-1 accent-[#ff7a00]" />
            <span><span className="font-medium">Caixa só minha</span><br /><span className="text-xs text-slate-500">Uma caixa só com os seus itens. Você paga o frete internacional e o imposto da caixa inteira.</span></span>
          </label>
        </fieldset>

        <fieldset className="space-y-2 text-sm">
          <legend className="mb-1 font-semibold">Como receber quando chegar na MLPB?</legend>
          {(
            [
              ["CORREIOS", "Correios", "Enviamos para o seu endereço, com rastreio."],
              ["MOTO", "Entrega por moto (Uber)", motoArea ? `Só para quem mora em ${motoArea}.` : "Só para quem mora perto da MLPB."],
              ["RETIRADA", "Retirada em mãos", "Combinamos com você pelo WhatsApp."],
            ] as const
          ).map(([v, t, d]) => (
            <label key={v} className={opt(delivery === v)}>
              <input type="radio" name="delivery" value={v} checked={delivery === v} onChange={() => setDelivery(v)} className="mt-1 accent-[#ff7a00]" />
              <span><span className="font-medium">{t}</span><br /><span className="text-xs text-slate-500">{d}</span></span>
            </label>
          ))}
        </fieldset>

        <label className="flex gap-2 rounded-lg border border-amber-700 bg-amber-950/40 p-2 text-xs text-amber-100">
          <input type="checkbox" name="terms" className="mt-0.5 h-4 w-4 accent-[#ff7a00]" />
          <span>
            Entendi que, quando a caixa chegar na MLPB, vou receber uma cobrança única com: a minha parte do frete internacional (pelo peso dos meus itens), a minha
            parte do imposto de importação pago pela MLPB (pelo valor dos meus itens) e o frete nacional/entrega. Meus itens só são enviados depois do pagamento.
            {shared && " Na caixa compartilhada, o valor total da caixa pode cair numa faixa de imposto mais alta."}
          </span>
        </label>

        {state?.error && <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{state.error}</p>}
        {state?.ok && <p className="rounded bg-green-950/60 p-2 text-sm text-green-300">Inscrição salva ✓</p>}
        <button className="btn-primary" disabled={pending || sel.size === 0}>{pending ? "Salvando…" : joined ? `Atualizar inscrição (${sel.size})` : `Confirmar inscrição (${sel.size})`}</button>
      </form>
      {joined && (
        <form onSubmit={submit}>
          <input type="hidden" name="listId" value={listId} />
          <input type="hidden" name="cancel" value="1" />
          <button className="btn-outline" disabled={pending}>Cancelar inscrição</button>
        </form>
      )}
    </div>
  );
}
