"use client";

import { useState, useTransition } from "react";
import type { MarketConfig } from "@/lib/market-prices";
import { refreshMarketAction, saveMarketConfigAction } from "./actions";

export function MarketSettings({ cfg }: { cfg: MarketConfig }) {
  const [c, setC] = useState(cfg);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <div className="card flex flex-wrap items-end gap-3 p-3 text-sm">
      <label className="space-y-1">
        <span className="block text-xs text-slate-500">Preço sugerido = mercado ×</span>
        <span className="flex items-center gap-1">
          <input className="input w-20" type="number" min={10} max={300} value={c.factor} onChange={(e) => setC({ ...c, factor: Number(e.target.value) })} />%
        </span>
      </label>
      <label className="space-y-1">
        <span className="block text-xs text-slate-500">Arredondar</span>
        <select className="input w-auto" value={c.round} onChange={(e) => setC({ ...c, round: e.target.value as MarketConfig["round"] })}>
          <option value="none">não arredondar</option>
          <option value="int">para reais inteiros</option>
          <option value="90">terminar em ,90</option>
        </select>
      </label>
      <label className="space-y-1">
        <span className="block text-xs text-slate-500">Mostrar só diferença acima de</span>
        <span className="flex items-center gap-1">
          <input className="input w-20" type="number" min={0} max={100} value={c.minDiff} onChange={(e) => setC({ ...c, minDiff: Number(e.target.value) })} />%
        </span>
      </label>
      <button type="button" className="btn-primary" disabled={pending} onClick={() => start(async () => { await saveMarketConfigAction(c); setMsg("Salvo ✅"); })}>
        Salvar regra
      </button>
      <button
        type="button"
        className="btn-outline ml-auto"
        disabled={pending}
        onClick={() => start(async () => { await refreshMarketAction(); setMsg("Ok! O site vai consultar todas de novo, aos poucos."); })}
      >
        🔄 Buscar preços de novo agora
      </button>
      {msg && <p className="w-full text-xs text-green-700">{msg}</p>}
    </div>
  );
}
