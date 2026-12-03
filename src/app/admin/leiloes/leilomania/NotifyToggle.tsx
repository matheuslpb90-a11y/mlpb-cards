"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toggleLeilomaniaNotifyAction } from "./actions";

export function NotifyToggle({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
      <div className="flex-1">
        <p className="font-semibold">📣 Avisar no grupo do WhatsApp</p>
        <p className="text-slate-500">1 hora antes e na hora que cada leilão seu na Leilomania começar, com a foto de uma carta, o link para dar lance e o seu link de cadastro.</p>
      </div>
      <button type="button" disabled={pending} onClick={() => start(async () => { await toggleLeilomaniaNotifyAction(!on); router.refresh(); })}
        className={`rounded-full px-4 py-2 font-bold ${on ? "bg-green-600 text-white" : "border border-slate-500 text-slate-300"}`}>
        {on ? "✅ Ligado" : "Desligado"}
      </button>
    </div>
  );
}
