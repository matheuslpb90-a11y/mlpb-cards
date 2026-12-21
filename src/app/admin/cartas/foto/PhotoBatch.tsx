"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import Link from "next/link";
import { CONDITIONS, FINISHES, LANGUAGES } from "@/lib/catalog";
import type { ScannedCard } from "@/lib/card-scan";
import { matchCardAction, saveScannedAction, scanPhotoAction, type MatchResult } from "./actions";

type Photo = { id: number; preview: string; status: "lendo" | "ok" | "erro"; count: number; error?: string };
type Fields = { name: string; setName: string; number: string; rarity: string; language: string; finish: string; condition: string; price: string; stock: number; imageUrl: string };
type Row = { id: number; photo: number; scanned: ScannedCard; status: "buscando" | "ok" | "nao-achou"; match?: MatchResult; f: Fields; include: boolean; showCands: boolean };

const centsToBRL = (c: number | null | undefined) => (c ? (c / 100).toFixed(2).replace(".", ",") : "");
function brlToCents(s: string): number | null {
  const t = s.trim().replace(/[R$\s]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** Reduz a foto no navegador (lado maior até 2400 px, JPEG) para caber no envio e manter o número legível. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let max = 2400;
  for (let attempt = 0; attempt < 4; attempt++) {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.85);
    if (url.length < 3_800_000) return url;
    max = Math.round(max * 0.8);
  }
  throw new Error("Foto grande demais");
}

let seq = 1;

export function PhotoBatch() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [saving, setSaving] = useState(false);
  const [defCondition, setDefCondition] = useState("NM");
  const queue = useRef<Row[]>([]);
  const workers = useRef(0);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);

  const patchRow = (id: number, p: Partial<Row> | ((r: Row) => Partial<Row>)) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...(typeof p === "function" ? p(r) : p) } : r)));
  const patchF = (id: number, p: Partial<Fields>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, f: { ...r.f, ...p } } : r)));

  // busca na base/preço de 3 em 3 cartas
  function pump() {
    while (workers.current < 3 && queue.current.length) {
      const row = queue.current.shift()!;
      workers.current++;
      matchCardAction(row.scanned)
        .then((m) => {
          const found = m.candidates.length > 0;
          patchRow(row.id, (r) => ({
            status: found ? "ok" : "nao-achou",
            match: m,
            f: { ...r.f, name: m.name || r.f.name, setName: m.setName || r.f.setName, number: m.number || r.f.number, rarity: m.rarity, imageUrl: m.imageUrl, price: r.f.price || centsToBRL(m.priceCents) },
          }));
        })
        .catch(() => patchRow(row.id, { status: "nao-achou" }))
        .finally(() => {
          workers.current--;
          pump();
        });
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setMsg({});
    const list = Array.from(files).slice(0, 20);
    for (const file of list) {
      const pid = seq++;
      setPhotos((ps) => [...ps, { id: pid, preview: URL.createObjectURL(file), status: "lendo", count: 0 }]);
      try {
        const dataUrl = await shrink(file);
        const r = await scanPhotoAction(dataUrl);
        if (r.error || !r.cards) throw new Error(r.error || "erro");
        const newRows: Row[] = r.cards.map((c) => ({
          id: seq++,
          photo: pid,
          scanned: c,
          status: "buscando",
          include: true,
          showCands: false,
          f: { name: c.name, setName: c.setName, number: c.number, rarity: "", language: c.language, finish: c.finish, condition: defCondition, price: "", stock: 1, imageUrl: "" },
        }));
        setRows((rs) => [...rs, ...newRows]);
        setPhotos((ps) => ps.map((p) => (p.id === pid ? { ...p, status: "ok", count: newRows.length } : p)));
        queue.current.push(...newRows);
        pump();
      } catch (e) {
        setPhotos((ps) => ps.map((p) => (p.id === pid ? { ...p, status: "erro", error: e instanceof Error ? e.message : "erro" } : p)));
      }
    }
  }

  const selected = rows.filter((r) => r.include);
  const busy = photos.some((p) => p.status === "lendo") || rows.some((r) => r.status === "buscando");
  const missing = selected.filter((r) => !r.f.name.trim() || !r.f.setName.trim() || !brlToCents(r.f.price) || r.f.stock < 1);

  async function save() {
    if (missing.length) {
      setMsg({ error: `Complete ${missing.length} carta(s) marcada(s) em vermelho (nome, coleção, preço e quantidade) ou desmarque.` });
      document.getElementById(`row-${missing[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSaving(true);
    setMsg({});
    const r = await saveScannedAction(
      selected.map((x) => ({ ...x.f, priceCents: brlToCents(x.f.price)!, stock: Number(x.f.stock) })),
    ).catch((e) => ({ error: String(e) }));
    setSaving(false);
    if ("ok" in r && r.ok) {
      setMsg({ ok: r.ok });
      setRows((rs) => rs.filter((x) => !x.include));
    } else setMsg({ error: r.error || "Não deu para cadastrar." });
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
        <input ref={galRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
        <button type="button" className="btn-primary" onClick={() => camRef.current?.click()}>📷 Tirar foto do lote</button>
        <button type="button" className="btn-outline" onClick={() => galRef.current?.click()}>🖼️ Escolher fotos (várias)</button>
        <label className="ml-auto flex items-center gap-2 text-sm">
          Estado padrão
          <select className="input w-auto py-1" value={defCondition} onChange={(e) => { setDefCondition(e.target.value); setRows((rs) => rs.map((r) => ({ ...r, f: { ...r.f, condition: e.target.value } }))); }}>
            {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.value}</option>)}
          </select>
        </label>
        <p className="w-full text-xs text-slate-500">💡 Dica: boa luz, sem reflexo, cartas retas e não muito pequenas na foto (até umas 20 por foto lê bem; com mais, o número pode ficar ilegível).</p>
      </div>

      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <div key={p.id} className="card w-28 p-1 text-center text-xs">
              <img src={p.preview} alt="" className="h-20 w-full rounded object-cover" />
              <div className="mt-1">
                {p.status === "lendo" ? "⏳ lendo… (até 1 min)" : p.status === "ok" ? `✅ ${p.count} carta(s)` : <span className="text-red-600">❌ {p.error}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-sm">
            <strong>{rows.length} carta(s) reconhecida(s)</strong>
            <button type="button" className="text-brand hover:underline" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, include: true })))}>marcar todas</button>
            <button type="button" className="text-slate-500 hover:underline" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, include: false })))}>desmarcar todas</button>
          </div>
          {rows.map((r, i) => {
            const bad = r.include && missing.includes(r);
            return (
              <div key={r.id} id={`row-${r.id}`} className={`card p-3 ${!r.include ? "opacity-50" : ""} ${bad ? "border-red-400 ring-1 ring-red-300" : ""}`}>
                <div className="flex gap-3">
                  <div className="w-20 shrink-0 text-center">
                    {r.f.imageUrl ? (
                      <img src={r.f.imageUrl} alt={r.f.name} className="aspect-[63/88] w-full rounded object-cover" />
                    ) : (
                      <div className="flex aspect-[63/88] w-full items-center justify-center rounded bg-slate-100 text-xs text-slate-500">{r.status === "buscando" ? "⏳" : "🃏"}</div>
                    )}
                    {(r.match?.candidates.length ?? 0) > 1 && (
                      <button type="button" className="mt-1 text-xs text-brand hover:underline" onClick={() => patchRow(r.id, { showCands: !r.showCands })}>
                        {r.showCands ? "fechar" : `outras (${r.match!.candidates.length - 1})`}
                      </button>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <input type="checkbox" checked={r.include} onChange={(e) => patchRow(r.id, { include: e.target.checked })} className="h-5 w-5" />
                      <span className="text-xs text-slate-500">#{i + 1}</span>
                      {r.status === "buscando" && <span className="text-xs text-slate-500">buscando na base e o preço…</span>}
                      {r.status === "nao-achou" && <span className="text-xs text-amber-700">⚠️ não achei na base — confira os dados</span>}
                      {!r.scanned.readable && <span className="text-xs text-amber-700">⚠️ foto pouco nítida — confira</span>}
                      <button type="button" className="ml-auto text-xs text-red-600 hover:underline" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>remover</button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <input className="input col-span-2" placeholder="Nome" value={r.f.name} onChange={(e) => patchF(r.id, { name: e.target.value })} />
                      <input className="input col-span-2 sm:col-span-1" placeholder="Coleção" value={r.f.setName} onChange={(e) => patchF(r.id, { setName: e.target.value })} />
                      <input className="input" placeholder="Número" value={r.f.number} onChange={(e) => patchF(r.id, { number: e.target.value })} />
                      <select className="input" value={r.f.language} onChange={(e) => patchF(r.id, { language: e.target.value })}>
                        {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.flag} {l.value}</option>)}
                      </select>
                      <select className="input" value={r.f.finish} onChange={(e) => patchF(r.id, { finish: e.target.value })}>
                        {FINISHES.map((f) => <option key={f}>{f}</option>)}
                      </select>
                      <select className="input" value={r.f.condition} onChange={(e) => patchF(r.id, { condition: e.target.value })}>
                        {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.value}</option>)}
                      </select>
                      <input className="input" type="number" min={1} max={999} value={r.f.stock} onChange={(e) => patchF(r.id, { stock: Math.max(1, Number(e.target.value) || 1) })} title="Quantidade" />
                      <div className="col-span-2">
                        <input className="input" inputMode="decimal" placeholder="Preço R$ (ex.: 12,50)" value={r.f.price} onChange={(e) => patchF(r.id, { price: e.target.value })} />
                        {r.match?.priceCents ? (
                          <p className="mt-0.5 text-xs text-slate-500">Mercado: R$ {centsToBRL(r.match.priceCents)} (MYP, {r.match.priceBasis})</p>
                        ) : r.status !== "buscando" ? (
                          <p className="mt-0.5 text-xs text-slate-500">Sem preço de mercado — digite o seu.</p>
                        ) : null}
                      </div>
                    </div>
                    {r.scanned.note && <p className="text-xs text-slate-500">📝 {r.scanned.note}</p>}
                  </div>
                </div>
                {r.showCands && r.match && (
                  <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {r.match.candidates.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        className={`rounded border p-0.5 text-[10px] ${r.f.imageUrl === (c.imageLarge || c.imageSmall) ? "border-brand ring-2 ring-brand-light" : "border-slate-200"}`}
                        onClick={() => {
                          patchF(r.id, { name: c.name, setName: c.setName || r.f.setName, number: c.number || r.f.number, imageUrl: c.imageLarge || c.imageSmall, ...(c.priceCents ? { price: centsToBRL(c.priceCents) } : {}) });
                          patchRow(r.id, { showCands: false });
                        }}
                      >
                        <img src={c.imageSmall} alt={c.name} loading="lazy" className="aspect-[63/88] w-full rounded object-cover" />
                        <span className="block truncate">{c.number} {c.setName}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {(msg.ok || msg.error) && (
        <p className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
          {msg.ok ? <>✅ {msg.ok} <Link href="/admin/cartas" className="underline">Ver cartas</Link></> : `❌ ${msg.error}`}
        </p>
      )}

      {rows.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-panel p-3 shadow-lg">
          <div className="mx-auto flex max-w-5xl items-center gap-3">
            <span className="text-sm text-slate-600">{busy ? "⏳ ainda buscando algumas cartas…" : `${selected.length} marcada(s)`}</span>
            <button type="button" className="btn-primary ml-auto" disabled={saving || busy || !selected.length} onClick={save}>
              {saving ? "Cadastrando…" : `Cadastrar ${selected.length} carta(s)`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
