"use client";

/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LANGUAGES } from "@/lib/catalog";
import { uploadImageAction } from "@/app/admin/actions";
import { shrinkImage } from "@/components/admin/ImageUploadField";
import {
  addCustomCardsAction, createCustomSetAction, deleteCustomCardAction, deleteCustomSetAction, updateCustomCardAction, updateCustomSetAction,
} from "./actions";

type Card = { id: string; number: string; name: string; imageUrl: string };
type Set = { id: string; name: string; code: string; language: string; cards: Card[] };

export function NewSet() {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [lang, setLang] = useState("Chinês");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <section className="card space-y-2 p-4">
      <p className="font-bold">➕ Nova coleção</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_120px_160px_auto]">
        <input className="input" placeholder="Nome (ex.: Gem Pack Vol. 4)" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" placeholder="Sigla (opcional)" value={code} onChange={(e) => setCode(e.target.value)} />
        <select className="input" value={lang} onChange={(e) => setLang(e.target.value)}>{LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.flag} {l.value}</option>)}</select>
        <button type="button" className="btn-primary" disabled={pending} onClick={() => start(async () => {
          const r = await createCustomSetAction(name, code, lang);
          if (r.error) return setMsg(r.error);
          setName(""); setCode(""); setMsg(""); router.refresh();
        })}>Criar</button>
      </div>
      {msg && <p className="text-sm text-red-300">{msg}</p>}
    </section>
  );
}

export function SetBox({ set }: { set: Set }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [meta, setMeta] = useState({ name: set.name, code: set.code, language: set.language });
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok?: unknown; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.error ?? (typeof r.ok === "string" ? r.ok : ""));
      router.refresh();
    });

  return (
    <section className="card space-y-3 p-4">
      <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(!open)}>
        <span className="text-lg font-bold">⭐ {set.name}</span>
        {set.code && <span className="rounded bg-brand/20 px-2 text-xs font-bold text-brand">{set.code}</span>}
        <span className="text-sm text-slate-500">{set.language} · {set.cards.length} carta(s)</span>
        <span className="ml-auto text-slate-400">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <>
          <div className="grid gap-2 sm:grid-cols-[1fr_120px_160px_auto_auto]">
            <input className="input" value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} />
            <input className="input" placeholder="Sigla" value={meta.code} onChange={(e) => setMeta({ ...meta, code: e.target.value })} />
            <select className="input" value={meta.language} onChange={(e) => setMeta({ ...meta, language: e.target.value })}>{LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.flag} {l.value}</option>)}</select>
            <button type="button" className="btn-outline" disabled={pending} onClick={() => run(() => updateCustomSetAction(set.id, meta.name, meta.code, meta.language))}>Salvar</button>
            <button type="button" className="btn-outline text-red-300" disabled={pending} onClick={() => confirm(`Apagar a coleção "${set.name}" e a lista de cartas dela? (o estoque já cadastrado NÃO é apagado)`) && run(() => deleteCustomSetAction(set.id))}>Apagar</button>
          </div>

          <div className="space-y-1">
            <p className="text-sm font-semibold">Adicionar cartas (uma por linha: número e nome)</p>
            <textarea className="input font-mono text-sm" rows={5} placeholder={"1101-07/196 Probopass\n1102-07/196 Pikachu\n…"} value={text} onChange={(e) => setText(e.target.value)} />
            <button type="button" className="btn-primary" disabled={pending || !text.trim()} onClick={() => run(async () => { const r = await addCustomCardsAction(set.id, text); if (!r.error) setText(""); return r; })}>Adicionar à lista</button>
          </div>
          {msg && <p className="text-sm text-green-300">{msg}</p>}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {set.cards.map((c) => <CardItem key={c.id} c={c} />)}
          </div>
        </>
      )}
    </section>
  );
}

function CardItem({ c }: { c: Card }) {
  const [d, setD] = useState({ number: c.number, name: c.name });
  const [busy, setBusy] = useState("");
  const router = useRouter();
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy("Enviando…");
    const up = await uploadImageAction(await shrinkImage(f));
    if (up.url) await updateCustomCardAction(c.id, { imageUrl: up.url });
    setBusy(up.error ?? "");
    router.refresh();
  }
  const save = async () => {
    if (d.number === c.number && d.name === c.name) return;
    await updateCustomCardAction(c.id, d);
    router.refresh();
  };
  return (
    <div className="space-y-1 rounded-xl bg-[#151515] p-2 text-xs">
      <label className="block cursor-pointer">
        {c.imageUrl ? <img src={c.imageUrl} alt={c.name} className="aspect-[63/88] w-full rounded-lg object-contain" /> : <div className="flex aspect-[63/88] items-center justify-center rounded-lg bg-black/40 text-center text-[11px] text-slate-400">📷<br />Enviar foto</div>}
        <input type="file" accept="image/*" className="hidden" onChange={onFile} />
      </label>
      {busy && <p className="text-amber-300">{busy}</p>}
      <input className="input !py-1 !px-2 text-xs" value={d.number} onChange={(e) => setD({ ...d, number: e.target.value })} onBlur={save} />
      <input className="input !py-1 !px-2 text-xs" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} onBlur={save} />
      <button type="button" className="text-[11px] text-red-300" onClick={async () => { if (confirm(`Tirar ${c.name} da lista?`)) { await deleteCustomCardAction(c.id); router.refresh(); } }}>remover</button>
    </div>
  );
}
