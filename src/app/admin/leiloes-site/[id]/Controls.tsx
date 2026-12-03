"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ItemEditor } from "./ItemEditor";
import { deleteItemAction, itemCommandAction, publishWebAuctionAction, voidVoteAction, webAuctionCommandAction, type ItemInput } from "../actions";

export function AuctionButtons({ id, status }: { id: string; status: string }) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok?: boolean; error?: string }>, ask?: string) => {
    if (ask && !confirm(ask)) return;
    start(async () => { const r = await fn(); setMsg(r.error ?? "✔ Feito"); router.refresh(); });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "DRAFT" && <button className="btn-primary" disabled={pending} onClick={() => run(() => publishWebAuctionAction(id), "Publicar? Os 5 valores de cada carta ficam congelados e o grupo é avisado.")}>🚀 Publicar / agendar</button>}
      {status === "SCHEDULED" && <button className="btn-outline" disabled={pending} onClick={() => run(() => webAuctionCommandAction(id, "rascunho"))}>Voltar para rascunho</button>}
      {status === "OPEN" && <button className="btn-outline" disabled={pending} onClick={() => run(() => webAuctionCommandAction(id, "encerrar"), "Encerrar agora? As cartas vão para quem está liderando e os invoices são gerados.")}>⏹ Encerrar agora</button>}
      {["DRAFT", "SCHEDULED", "OPEN"].includes(status) && <button className="btn-outline text-red-300" disabled={pending} onClick={() => run(() => webAuctionCommandAction(id, "cancelar"), "Cancelar o leilão inteiro? Ninguém leva as cartas.")}>Cancelar leilão</button>}
      {msg && <span className={msg.startsWith("✔") ? "text-green-300" : "text-red-300"}>{msg}</span>}
    </div>
  );
}

export function ItemActions({ auctionId, itemId, status, editable, initial, drafts }: { auctionId: string; itemId: string; status: string; editable: boolean; initial: ItemInput; drafts: { id: string; label: string }[] }) {
  const [edit, setEdit] = useState(false);
  const [target, setTarget] = useState(drafts[0]?.id ?? "");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok?: boolean; error?: string }>, ask?: string) => {
    if (ask && !confirm(ask)) return;
    start(async () => { const r = await fn(); setMsg(r.error ?? "✔"); router.refresh(); });
  };
  const b = "rounded-lg border px-2 py-1 text-xs hover:border-brand";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {editable && <button className={b} onClick={() => setEdit(!edit)}>✏️ Editar</button>}
        {editable && <button className={`${b} text-red-300`} disabled={pending} onClick={() => run(() => deleteItemAction(auctionId, itemId), "Tirar esta carta do leilão?")}>Remover</button>}
        {!editable && status === "OPEN" && <button className={`${b} text-red-300`} disabled={pending} onClick={() => run(() => itemCommandAction(itemId, "cancelar"), "Cancelar esta carta? Ninguém leva.")}>Cancelar carta</button>}
        {status === "PAYMENT_EXPIRED" && <button className={b} disabled={pending} onClick={() => run(() => itemCommandAction(itemId, "segundo"), "Oferecer ao 2º colocado? Ele recebe o invoice com o valor que votou.")}>Oferecer ao 2º colocado</button>}
        {["UNSOLD", "PAYMENT_EXPIRED", "CANCELLED"].includes(status) && (
          drafts.length ? (
            <span className="flex items-center gap-1">
              <select className="rounded border bg-black px-1 py-1 text-xs" value={target} onChange={(e) => setTarget(e.target.value)}>{drafts.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
              <button className={b} disabled={pending} onClick={() => run(() => itemCommandAction(itemId, "republicar", target))}>Republicar</button>
            </span>
          ) : <span className="text-[11px] text-slate-500">Para republicar, crie um leilão em rascunho.</span>
        )}
        {msg && <span className={`text-xs ${msg === "✔" ? "text-green-300" : "text-red-300"}`}>{msg}</span>}
      </div>
      {edit && <ItemEditor auctionId={auctionId} initial={initial} onDone={() => setEdit(false)} />}
    </div>
  );
}

export function VoidVoteButton({ voteId }: { voteId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button className="text-[11px] text-red-300 underline" disabled={pending}
      onClick={() => confirm("Anular este voto? A carta volta para o voto anterior. Fica registrado no log.") && start(async () => { const r = await voidVoteAction(voteId); if ("error" in r && r.error) alert(r.error); router.refresh(); })}>
      anular
    </button>
  );
}

export function NewItem({ auctionId }: { auctionId: string }) {
  const [open, setOpen] = useState(false);
  return open ? <ItemEditor auctionId={auctionId} onDone={() => setOpen(false)} /> : <button className="btn-primary" onClick={() => setOpen(true)}>➕ Adicionar carta</button>;
}
