"use client";

/* eslint-disable @next/next/no-img-element */
import { useActionState, useEffect, useRef, useState } from "react";
import { shrinkImage } from "@/components/admin/ImageUploadField";
import { createJpRequestAction, uploadJpPhotoAction } from "@/app/japao/actions";

export function JpRequestForm() {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [state, action, pending] = useActionState(createJpRequestAction, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
      setPhotos([]);
      setOpen(false);
    }
  }, [state]);

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, 3 - photos.length);
    e.target.value = "";
    for (const f of files) {
      setMsg("Enviando foto…");
      try {
        const r = await uploadJpPhotoAction(await shrinkImage(f, 1200));
        if (r.url) setPhotos((p) => [...p, r.url!].slice(0, 3));
        else setMsg(r.error ?? "Não foi possível enviar a foto.");
      } catch {
        setMsg("Não foi possível ler essa imagem. Use JPG ou PNG.");
      }
    }
    setMsg("");
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-3 bg-gradient-to-br from-brand-light via-panel to-panel p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold">Procurando uma carta ou produto específico?</h2>
          <p className="text-sm text-slate-600">Cartas, slabs, booster boxes e figuras do Japão. A gente cota e compra para você.</p>
        </div>
        {!open && <button type="button" className="btn-primary shrink-0" onClick={() => setOpen(true)}>Fazer pedido</button>}
      </div>
      {state?.ok && !open && <p className="border-t border-slate-200 bg-green-950/50 p-3 text-sm text-green-300">✓ Pedido enviado! Você recebe a cotação aqui mesmo, em “Minhas cotações”.</p>}
      {open && (
        <form ref={formRef} action={action} className="space-y-3 border-t border-slate-200 p-5">
          <input type="hidden" name="photos" value={JSON.stringify(photos)} />
          <div>
            <label className="label">O que você procura?</label>
            <textarea name="description" required rows={3} className="input" placeholder="Ex.: Pikachu ex SAR 234/193, japonesa, NM — ou Booster box Terastal Festival lacrada" />
          </div>
          <div>
            <label className="label">Link (opcional)</label>
            <input name="link" type="url" inputMode="url" className="input" placeholder="Mercari, Yahoo Leilões ou loja japonesa" />
          </div>
          <div>
            <label className="label">Fotos (até 3)</label>
            <div className="flex flex-wrap items-center gap-2">
              {photos.map((p) => (
                <div key={p} className="relative">
                  <img src={p} alt="" className="h-20 w-20 rounded-lg object-cover" />
                  <button type="button" aria-label="Remover foto" className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-red-600 text-xs font-bold text-white" onClick={() => setPhotos((x) => x.filter((y) => y !== p))}>×</button>
                </div>
              ))}
              {photos.length < 3 && (
                <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500 hover:border-brand">
                  <span className="text-xl">📷</span>Adicionar
                  <input type="file" accept="image/*" multiple className="hidden" onChange={onFiles} />
                </label>
              )}
              {msg && <span className="text-sm text-slate-500">{msg}</span>}
            </div>
          </div>
          <div>
            <label className="label">Observação (opcional)</label>
            <textarea name="note" rows={2} className="input" placeholder="Condição desejada, valor máximo, prazo…" />
          </div>
          {state?.error && <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{state.error}</p>}
          <div className="flex gap-2">
            <button className="btn-primary flex-1 sm:flex-none" disabled={pending || !!msg}>{pending ? "Enviando…" : "Enviar pedido"}</button>
            <button type="button" className="btn-outline" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}
