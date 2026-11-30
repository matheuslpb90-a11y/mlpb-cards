"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fixSetNamesAction } from "./actions";
import type { AuditRow } from "@/lib/set-audit";

export function Review({ rows }: { rows: AuditRow[] }) {
  const [sel, setSel] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((r) => [r.id, r.confident])));
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.suggestion])));
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const chosen = rows.filter((r) => sel[r.id] && names[r.id]?.trim());

  const apply = () => {
    if (!confirm(`Corrigir a coleção de ${chosen.length} carta(s)? Cadastros duplicados serão juntados (estoque somado).`)) return;
    start(async () => {
      const r = await fixSetNamesAction(chosen.map((c) => ({ id: c.id, setName: names[c.id].trim() })));
      setMsg(r.ok);
      router.refresh();
    });
  };

  if (!rows.length) return <p className="card p-6 text-center text-green-300">✔ Nenhuma carta com coleção errada encontrada.</p>;
  return (
    <div className="space-y-3 pb-24">
      {msg && <p className="rounded bg-green-950/60 p-3 text-sm text-green-300">{msg}</p>}
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="self-center text-slate-400">{rows.length} carta(s) com coleção suspeita</span>
        <button type="button" className="btn-outline" onClick={() => setSel(Object.fromEntries(rows.map((r) => [r.id, !!r.suggestion])))}>Marcar todas com sugestão</button>
        <button type="button" className="btn-outline" onClick={() => setSel({})}>Desmarcar todas</button>
      </div>
      <div className="card divide-y">
        {rows.map((r) => (
          <label key={r.id} className={`flex flex-wrap items-center gap-3 p-3 text-sm ${sel[r.id] ? "bg-brand/5" : ""}`}>
            <input type="checkbox" checked={!!sel[r.id]} onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })} className="h-5 w-5" />
            <div className="min-w-[200px] flex-1">
              <p className="font-semibold">{r.name} <span className="text-slate-400">· {r.number}</span> {!r.active && <span className="text-xs text-slate-500">(fora do catálogo)</span>}</p>
              <p className="text-xs text-slate-500">{r.language} · {r.finish} · {r.condition} · estoque {r.stock}</p>
              <p className="text-xs text-red-300">Está em: {r.setName}</p>
              <p className={`text-xs ${r.confident ? "text-green-300" : "text-amber-300"}`}>{r.confident ? "✓ " : "⚠️ "}{r.reason}</p>
            </div>
            <div className="w-full sm:w-64">
              <span className="text-xs text-slate-500">Coleção certa</span>
              <input className="input !py-1 text-sm" value={names[r.id] ?? ""} onChange={(e) => setNames({ ...names, [r.id]: e.target.value })} placeholder="Nome da coleção" />
            </div>
          </label>
        ))}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-black/90 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <p className="flex-1 text-sm text-slate-300"><b className="text-white">{chosen.length}</b> carta(s) marcadas para corrigir</p>
          <button type="button" className="btn-primary" disabled={pending || !chosen.length} onClick={apply}>{pending ? "Corrigindo…" : "Corrigir marcadas"}</button>
        </div>
      </div>
    </div>
  );
}
