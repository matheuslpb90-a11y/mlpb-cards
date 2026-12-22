"use client";

import { useActionState } from "react";
import { jpCardPayAction } from "@/app/japao/actions";
import { formatReais } from "@/lib/jp/format";

/** Botão "Pagar no cartão" com o valor e a taxa mostrados antes do clique. */
export function JpCardPay({ kind, chargeId, baseCents, feeCents, totalCents, feePct }: { kind: "ITENS" | "ENVIO"; chargeId?: string; baseCents: number; feeCents: number; totalCents: number; feePct: number }) {
  const [state, action, pending] = useActionState(jpCardPayAction, undefined);
  const pct = String(feePct).replace(".", ",");
  return (
    <form action={action} className="space-y-1 rounded-lg border border-slate-300 p-3 text-sm">
      <input type="hidden" name="kind" value={kind} />
      {chargeId && <input type="hidden" name="chargeId" value={chargeId} />}
      <p className="font-semibold">💳 Ou pague no cartão de crédito</p>
      <p className="flex justify-between"><span>Valor</span><span className="tabular-nums">{formatReais(baseCents)}</span></p>
      {feeCents > 0 && <p className="flex justify-between"><span>Taxa do cartão ({pct}%)</span><span className="tabular-nums">{formatReais(feeCents)}</span></p>}
      <p className="flex justify-between font-bold"><span>Total no cartão</span><span className="tabular-nums">{formatReais(totalCents)}</span></p>
      <p className="text-xs text-slate-500">No Pix não há taxa. O pagamento no cartão é feito na InfinitePay e confirmado automaticamente.</p>
      {state?.error && <p className="text-red-400">{state.error}</p>}
      <button className="btn-outline w-full" disabled={pending}>{pending ? "Abrindo pagamento…" : `Pagar ${formatReais(totalCents)} no cartão`}</button>
    </form>
  );
}
