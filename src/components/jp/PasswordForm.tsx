"use client";

import { useActionState, useEffect, useRef } from "react";
import { changePasswordAction } from "@/app/japao/actions";

export function PasswordForm({ google }: { google: boolean }) {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <div>
        <label className="label">Senha atual{google && <span className="text-xs text-slate-500"> (se você entra só com o Google, deixe em branco)</span>}</label>
        <input type="password" name="current" className="input" autoComplete="current-password" required={!google} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Nova senha</label><input type="password" name="password" minLength={8} className="input" autoComplete="new-password" required /></div>
        <div><label className="label">Repita a nova senha</label><input type="password" name="confirm" minLength={8} className="input" autoComplete="new-password" required /></div>
      </div>
      {state?.error && <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{state.error}</p>}
      {state?.ok && <p className="rounded bg-green-950/60 p-2 text-sm text-green-300">Senha alterada! Os outros aparelhos foram desconectados.</p>}
      <button className="btn-outline" disabled={pending}>{pending ? "Salvando…" : "Trocar senha"}</button>
    </form>
  );
}
