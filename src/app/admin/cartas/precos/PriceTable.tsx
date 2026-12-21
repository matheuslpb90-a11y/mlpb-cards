"use client";

/* eslint-disable @next/next/no-img-element */
import { useMemo, useState } from "react";
import { applyPricesAction } from "./actions";

export type PriceRow = {
  id: string;
  name: string;
  setName: string;
  number: string;
  language: string;
  finish: string;
  condition: string;
  priceCents: number;
  imageUrl: string;
  stock: number;
  marketCents: number;
  basis: string;
  link: string;
  suggested: number;
  diff: number;
  checkedAt: string;
};

const brl = (c: number) => (c / 100).toFixed(2).replace(".", ",");
function toCents(s: string): number | null {
  const t = s.trim().replace(/[R$\s]/g, "");
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return t && Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

export function PriceTable({ rows, minDiff }: { rows: PriceRow[]; minDiff: number }) {
  const [filter, setFilter] = useState<"all" | "up" | "down">("all");
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});

  const shown = useMemo(() => rows.filter((r) => !done.has(r.id) && (filter === "all" || (filter === "up" ? r.diff > 0 : r.diff < 0))), [rows, filter, done]);
  const picked = shown.filter((r) => checked[r.id]);

  async function apply() {
    const items = picked.map((r) => ({ id: r.id, cents: edited[r.id] !== undefined ? toCents(edited[r.id]) ?? 0 : r.suggested }));
    if (items.some((i) => !i.cents)) return setMsg({ error: "Tem preço inválido em alguma carta marcada." });
    if (!confirm(`Mudar o preço de ${items.length} carta(s)?`)) return;
    setBusy(true);
    const r = await applyPricesAction(items).catch((e) => ({ error: String(e) }));
    setBusy(false);
    if ("ok" in r && r.ok) {
      setMsg({ ok: r.ok });
      setDone((d) => new Set([...d, ...items.map((i) => i.id)]));
      setChecked({});
    } else setMsg({ error: r.error || "Erro ao aplicar." });
  }

  if (!rows.length)
    return (
      <p className="card p-4 text-sm text-slate-600">
        Nenhuma carta com diferença acima de {minDiff}% (ou o site ainda está consultando). Volte daqui a alguns minutos.
      </p>
    );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select className="input w-auto py-1" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="all">Todas ({rows.length - done.size})</option>
          <option value="up">⬆️ Mais baratas que o mercado (subir preço)</option>
          <option value="down">⬇️ Mais caras que o mercado (baixar preço)</option>
        </select>
        <button type="button" className="text-brand hover:underline" onClick={() => setChecked(Object.fromEntries(shown.map((r) => [r.id, true])))}>marcar todas</button>
        <button type="button" className="text-slate-500 hover:underline" onClick={() => setChecked({})}>desmarcar</button>
        <button type="button" className="btn-primary ml-auto" disabled={busy || !picked.length} onClick={apply}>
          {busy ? "Aplicando…" : `Aplicar ${picked.length} preço(s)`}
        </button>
      </div>
      {(msg.ok || msg.error) && <p className={`rounded-lg p-2 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.ok ? `✅ ${msg.ok}` : `❌ ${msg.error}`}</p>}
      <div className="card divide-y divide-slate-100">
        {shown.map((r) => (
          <label key={r.id} className="flex cursor-pointer items-center gap-3 p-2 text-sm hover:bg-slate-50">
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={!!checked[r.id]} onChange={(e) => setChecked((c) => ({ ...c, [r.id]: e.target.checked }))} />
            {r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded object-cover" /> : <div className="h-14 w-10 shrink-0 rounded bg-slate-100" />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.name} <span className="text-slate-400">{r.number}</span></p>
              <p className="truncate text-xs text-slate-500">{r.setName} · {r.language} · {r.finish} · {r.condition} · {r.stock} un.</p>
              <p className="text-xs text-slate-500">
                Mercado: <a href={r.link} target="_blank" rel="noreferrer" className="underline" onClick={(e) => e.stopPropagation()}>R$ {brl(r.marketCents)}</a> ({r.basis})
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xs text-slate-500">Hoje R$ {brl(r.priceCents)}</p>
              <p className={`text-xs font-semibold ${r.diff > 0 ? "text-green-700" : "text-red-600"}`}>{r.diff > 0 ? "⬆️ +" : "⬇️ "}{r.diff}%</p>
              <input
                className="input mt-1 w-24 py-1 text-right"
                inputMode="decimal"
                value={edited[r.id] ?? brl(r.suggested)}
                onClick={(e) => e.preventDefault()}
                onChange={(e) => setEdited((x) => ({ ...x, [r.id]: e.target.value }))}
                title="Preço novo (pode editar)"
              />
            </div>
          </label>
        ))}
      </div>
    </div>
  );
}
