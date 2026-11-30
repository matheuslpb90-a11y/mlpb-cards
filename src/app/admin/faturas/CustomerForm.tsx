"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveCustomerAction } from "./actions";

type Data = { whatsapp: string; name: string; cpf: string; cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string; notes: string };
const EMPTY: Data = { whatsapp: "", name: "", cpf: "", cep: "", street: "", number: "", complement: "", neighborhood: "", city: "", state: "", notes: "" };

/** Cadastro básico de quem arrematou (nome, CPF e endereço), aberto direto no invoice. */
export function CustomerForm({ phone, initial, summary }: { phone: string; initial: Partial<Data> | null; summary: string }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Data>({ ...EMPTY, whatsapp: phone, ...(initial ?? {}) });
  const [msg, setMsg] = useState("");
  const [loadingCep, setLoadingCep] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof Data) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });

  async function lookup(cep: string) {
    const digits = cep.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setLoadingCep(true);
    try {
      const r = await (await fetch(`https://viacep.com.br/ws/${digits}/json/`)).json();
      if (!r.erro) setD((p) => ({ ...p, street: r.logradouro || p.street, neighborhood: r.bairro || p.neighborhood, city: r.localidade || p.city, state: r.uf || p.state }));
    } catch {
      /* preenche à mão */
    }
    setLoadingCep(false);
  }

  const save = () =>
    start(async () => {
      const r = await saveCustomerAction(phone, d);
      if (r.error) return setMsg(r.error);
      setMsg("");
      setOpen(false);
      router.refresh();
    });

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={initial?.name ? "text-slate-400" : "text-amber-300"}>{summary}</span>
        <button type="button" className="rounded-lg border px-2 py-1 hover:border-brand" onClick={() => setOpen(true)}>
          👤 {initial?.name ? "Editar cadastro" : "Cadastrar cliente"}
        </button>
      </div>
    );

  const inp = "input !py-1.5 text-sm";
  return (
    <div className="mt-2 w-full space-y-2 rounded-xl border border-brand/40 bg-black/30 p-3">
      <p className="text-sm font-bold">👤 Cadastro de +{phone}</p>
      <div>
        <label className="text-xs text-slate-400">📱 WhatsApp (com DDD — confira se tem o 9 na frente)</label>
        <input className={inp} inputMode="tel" placeholder="Ex.: 11 94071-5147" value={d.whatsapp} onChange={set("whatsapp")} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className={inp} placeholder="Nome completo *" value={d.name} onChange={set("name")} />
        <input className={inp} placeholder="CPF (opcional)" inputMode="numeric" value={d.cpf} onChange={set("cpf")} />
      </div>
      <div className="grid grid-cols-6 gap-2">
        <input className={`${inp} col-span-2`} placeholder={loadingCep ? "buscando…" : "CEP"} inputMode="numeric" value={d.cep} onChange={set("cep")} onBlur={(e) => lookup(e.target.value)} />
        <input className={`${inp} col-span-4`} placeholder="Rua" value={d.street} onChange={set("street")} />
        <input className={`${inp} col-span-2`} placeholder="Número" value={d.number} onChange={set("number")} />
        <input className={`${inp} col-span-4`} placeholder="Complemento" value={d.complement} onChange={set("complement")} />
        <input className={`${inp} col-span-3`} placeholder="Bairro" value={d.neighborhood} onChange={set("neighborhood")} />
        <input className={`${inp} col-span-2`} placeholder="Cidade" value={d.city} onChange={set("city")} />
        <input className={`${inp} col-span-1`} placeholder="UF" maxLength={2} value={d.state} onChange={set("state")} />
      </div>
      <textarea className={inp} rows={2} placeholder="Observações (opcional)" value={d.notes} onChange={set("notes")} />
      {msg && <p className="text-sm text-red-300">{msg}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={save}>{pending ? "Salvando…" : "Salvar cadastro"}</button>
        <button type="button" className="btn-outline" onClick={() => setOpen(false)}>Cancelar</button>
      </div>
      <p className="text-[11px] text-slate-500">Os invoices passam a ser enviados para esse WhatsApp. O nome passa a aparecer em todos os invoices e caixas desse número, e o endereço já vem preenchido quando ele pedir o envio da caixa.</p>
    </div>
  );
}
