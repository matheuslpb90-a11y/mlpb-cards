"use client";

import { useState, useTransition } from "react";
import { setWaOptInAction } from "./actions";

export function OptIn({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <label className="card flex items-center gap-3 p-3 text-sm">
      <input type="checkbox" className="h-5 w-5" checked={on} disabled={pending} onChange={(e) => { const v = e.target.checked; setOn(v); start(async () => { await setWaOptInAction(v); }); }} />
      <span>📱 Receber avisos do leilão no meu WhatsApp (quando me cobrirem, quando eu vencer e lembretes de pagamento)</span>
    </label>
  );
}
