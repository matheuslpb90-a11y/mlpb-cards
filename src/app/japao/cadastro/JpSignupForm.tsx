"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AddressFields } from "@/components/AddressFields";
import { jpSignupAction } from "../actions";

type U = Record<"name" | "phone" | "cpf" | "cep" | "street" | "number" | "complement" | "neighborhood" | "city" | "state", string>;

export function JpSignupForm({ user }: { user: U }) {
  const [state, action, pending] = useActionState(jpSignupAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Nome completo</label><input name="name" defaultValue={user.name} className="input" required autoComplete="name" /></div>
        <div><label className="label">CPF</label><input name="cpf" defaultValue={user.cpf} className="input" inputMode="numeric" placeholder="000.000.000-00" required /></div>
        <div><label className="label">WhatsApp (com DDD)</label><input name="phone" defaultValue={user.phone} className="input" inputMode="tel" placeholder="(11) 99999-9999" required autoComplete="tel" /></div>
      </div>
      <AddressFields defaults={user} />
      <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" name="terms" required className="mt-1 h-4 w-4 accent-[#ff7a00]" />
          <span>Li e aceito os <Link href="/japao/termos" target="_blank" className="text-brand underline">Termos do serviço de encomenda</Link>.</span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="privacy" required className="mt-1 h-4 w-4 accent-[#ff7a00]" />
          <span>Li e aceito a <Link href="/japao/privacidade" target="_blank" className="text-brand underline">Política de Privacidade (LGPD)</Link> e autorizo o uso dos meus dados para as encomendas.</span>
        </label>
      </div>
      {state?.error && <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{state.error}</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={pending}>{pending ? "Salvando…" : "Concluir cadastro"}</button>
    </form>
  );
}
