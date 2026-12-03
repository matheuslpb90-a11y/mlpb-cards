"use client";

/* eslint-disable @next/next/no-img-element */

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ItemEditor } from "./ItemEditor";
import { addFromStockAction, deleteItemAction, importItemsAction, itemCommandAction, publishWebAuctionAction, searchStockAction, voidVoteAction, webAuctionCommandAction, type ItemInput } from "../actions";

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

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-b-none p-0 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center gap-3 bg-gradient-to-r from-orange-600 to-red-600 px-4 py-3 text-white">
          <span className="text-lg font-bold">{title}</span>
          <button className="ml-auto text-2xl" onClick={onClose} aria-label="Fechar">✕</button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

/** Barra “Itens do leilão”: 📚 Coleção (estoque) · ♻️ Importar (lista) · ＋ Adicionar (busca no catálogo). */
export function ItemsToolbar({ auctionId, count }: { auctionId: string; count: number }) {
  const [open, setOpen] = useState<"" | "colecao" | "importar" | "adicionar">("");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Awaited<ReturnType<typeof searchStockAction>>>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const close = () => { setOpen(""); setMsg(""); setSel([]); setFound([]); setQ(""); };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-400">{count} {count === 1 ? "item" : "itens"}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button className="rounded-full border border-teal-500 px-4 py-1.5 text-sm font-bold text-teal-300" onClick={() => setOpen("colecao")}>📚 Coleção</button>
          <button className="rounded-full border border-orange-500 px-4 py-1.5 text-sm font-bold text-orange-300" onClick={() => setOpen("importar")}>♻️ Importar</button>
          <button className="rounded-full bg-gradient-to-r from-orange-500 to-red-600 px-4 py-1.5 text-sm font-bold text-white" onClick={() => setOpen("adicionar")}>＋ Adicionar</button>
        </span>
      </div>
      {open === "adicionar" && (
        <Modal title="＋ Adicionar carta" onClose={close}>
          <ItemEditor auctionId={auctionId} onDone={close} />
        </Modal>
      )}
      {open === "colecao" && (
        <Modal title="📚 Do seu estoque" onClose={close}>
          <input className="input" autoFocus placeholder="Buscar no estoque (nome, número ou coleção)…" value={q}
            onChange={(e) => { setQ(e.target.value); if (e.target.value.trim().length >= 2) start(async () => setFound(await searchStockAction(e.target.value))); else setFound([]); }} />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {found.map((c) => {
              const on = sel.includes(c.id);
              return (
                <button key={c.id} type="button" onClick={() => setSel(on ? sel.filter((x) => x !== c.id) : [...sel, c.id])}
                  className={`rounded-lg border-2 p-1 text-left text-xs ${on ? "border-brand bg-brand/10" : "border-transparent hover:border-slate-500"}`}>
                  {c.imageUrl ? <img src={c.imageUrl} alt="" className="aspect-[63/88] w-full rounded object-cover" /> : <div className="flex aspect-[63/88] items-center justify-center rounded bg-black/40">🃏</div>}
                  <span className="block truncate font-semibold">{on ? "✓ " : ""}{c.name}</span>
                  <span className="block truncate text-slate-400">{c.setName} {c.number}</span>
                  <span className="block truncate text-slate-500">{c.condition} · {c.language} · {c.finish} · estoque {c.stock}</span>
                </button>
              );
            })}
          </div>
          <div className="sticky bottom-0 mt-3 flex items-center gap-2 bg-[#141414] py-2">
            <span className="text-sm text-slate-400">{sel.length} selecionada(s)</span>
            <button className="btn-primary ml-auto" disabled={pending || !sel.length} onClick={() => start(async () => {
              setMsg("Adicionando e buscando os preços na MYP…");
              const r = await addFromStockAction(auctionId, sel);
              setMsg("error" in r && r.error ? r.error : (r as { ok: string }).ok);
              setSel([]); router.refresh();
            })}>Adicionar selecionadas</button>
          </div>
          {msg && <p className="text-sm text-green-300">{msg}</p>}
        </Modal>
      )}
      {open === "importar" && (
        <Modal title="♻️ Importar lista" onClose={close}>
          <p className="text-sm text-slate-400">Uma carta por linha: <b>Nome; número; valor de mercado; condição; idioma; tipo</b>. Só o nome é obrigatório — sem valor, o site busca na MYP.</p>
          <textarea className="input mt-2 font-mono text-sm" rows={8} placeholder={"Charizard ex; 199/165; 850; NM; Português; Foil\nPikachu; 58/102\nUmbreon VMAX; 215/203; ; NM; Inglês"} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary mt-2" disabled={pending || !text.trim()} onClick={() => start(async () => {
            setMsg("Importando…");
            const r = await importItemsAction(auctionId, text);
            setMsg("error" in r && r.error ? r.error : (r as { ok: string }).ok);
            if (!("error" in r)) setText("");
            router.refresh();
          })}>Importar</button>
          {msg && <p className="mt-2 text-sm text-green-300">{msg}</p>}
        </Modal>
      )}
    </>
  );
}
