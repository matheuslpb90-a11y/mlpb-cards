"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { walletAdjustAction } from "./actions";

export function WalletForm({ phone = "", name = "" }: { phone?: string; name?: string }) {
  const [f, setF] = useState({ phone, name, kind: "CREDITO" as "CREDITO" | "FRETE", amount: "", reason: "" });
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <section className="card space-y-2 p-4 text-sm">
      <p className="font-bold">➕ Lançar na carteira</p>
      <div className="flex gap-2">
        {(["CREDITO", "FRETE"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setF({ ...f, kind: k })} className={`rounded-lg border px-3 py-1 text-xs ${f.kind === k ? "border-brand text-brand" : "text-slate-500"}`}>{k === "CREDITO" ? "💰 Crédito (R$)" : "🚚 Frete grátis"}</button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" placeholder="WhatsApp do cliente (DDD + número)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <input className="input" placeholder="Nome (opcional)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className="input" inputMode="decimal" placeholder={f.kind === "CREDITO" ? "Valor em R$ (ex.: 50 ou −20)" : "Quantidade (ex.: 1 ou −1)"} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <input className="input" placeholder="Motivo (ex.: prêmio, cortesia, troca)" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
      </div>
      <button className="btn-primary" disabled={pending} onClick={() => start(async () => { const r = await walletAdjustAction(f); setMsg(r.error ?? r.ok ?? ""); if (r.ok) { setF({ ...f, amount: "", reason: "" }); router.refresh(); } })}>Lançar</button>
      {msg && <span className={`ml-2 ${msg.startsWith("✔") ? "text-green-300" : "text-red-300"}`}>{msg}</span>}
    </section>
  );
}
