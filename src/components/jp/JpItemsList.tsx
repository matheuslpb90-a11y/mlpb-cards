"use client";

import { useState } from "react";
import { formatReais, JP_CONDITION_LABEL, JP_ITEM_LABEL } from "@/lib/jp/format";
import { Badge, ITEM_TONE, JpPhoto, SavingBadge } from "./JpBits";

/** Só os campos que o cliente pode ver. */
export type JpItemView = { id: string; name: string; photo: string; condition: string; quantity: number; priceCents: number; savingsCents: number; savingsPct: number; paid: boolean; status: string };

const FILTERS = [
  { key: "ALL", label: "Todos" },
  { key: "COMPRADO", label: "Comprado" },
  { key: "A_CAMINHO", label: "A caminho" },
  { key: "ARMAZEM", label: "No fornecedor" },
  { key: "NA_LISTA", label: "Na lista" },
  { key: "ENVIADO", label: "A caminho do Brasil" },
  { key: "NO_BRASIL", label: "Na MLPB" },
  { key: "SAIU", label: "Enviado para você" },
  { key: "ENTREGUE", label: "Entregue" },
];

export function JpItemsList({ items }: { items: JpItemView[] }) {
  const [f, setF] = useState("ALL");
  const match = (key: string, s: string) => key === "ALL" || key === s;
  const shown = items.filter((i) => match(f, i.status));
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Minhas cartas e lotes</h2>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((x) => (
          <button key={x.key} type="button" onClick={() => setF(x.key)} className={`shrink-0 rounded-full border px-3 py-1 text-sm font-semibold ${f === x.key ? "border-brand bg-brand text-gray-950" : "border-slate-300 text-slate-600"}`}>
            {x.label} <span className="opacity-70">{items.filter((i) => match(x.key, i.status)).length}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="card p-4 text-sm text-slate-500">Nenhum item aqui.</p>}
      {shown.map((i) => (
        <article key={i.id} className="card flex gap-3 p-3">
          <JpPhoto src={i.photo} alt={i.name} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-semibold leading-snug">{i.name}</p>
            <div className="flex flex-wrap gap-1">
              <Badge tone={ITEM_TONE[i.status]}>{JP_ITEM_LABEL[i.status] ?? i.status}</Badge>
              <Badge>{JP_CONDITION_LABEL[i.condition] ?? i.condition}</Badge>
              <Badge>{i.quantity} carta(s)</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{formatReais(i.priceCents)}</span>
              {!i.paid && <span className="text-xs font-semibold text-amber-300">pagamento pendente</span>}
              {i.savingsCents > 0 && <SavingBadge cents={i.savingsCents} pct={i.savingsPct} done />}
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}
