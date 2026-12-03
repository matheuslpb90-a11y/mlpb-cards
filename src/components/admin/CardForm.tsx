"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveCardAction, uploadImageAction } from "@/app/admin/actions";
import { CardImage } from "@/components/CardImage";
import { CONDITIONS, FINISHES, LANGUAGES, PRODUCT_CATEGORIES, variantKey } from "@/lib/catalog";
import { CardLookup, type LookupResult } from "./CardLookup";
import { ligaUrl } from "@/lib/price-links";
import { shrinkImage } from "./ImageUploadField";

export type CardFormValues = {
  id?: string;
  kind: "CARTA" | "PRODUTO";
  category: string;
  featured: boolean;
  name: string;
  game: string;
  setName: string;
  number: string;
  rarity: string;
  condition: string;
  finish: string;
  language: string;
  price: string;
  compareAt: string;
  stock: number;
  imageUrl: string;
  description: string;
  active: boolean;
};

export function CardForm({ initial }: { initial: CardFormValues }) {
  const [state, action, pending] = useActionState(saveCardAction, undefined);
  const [v, setV] = useState(initial);
  // erro: leva até o campo que falta, marca em vermelho e mostra o aviso
  const formRef = useRef<HTMLFormElement>(null);
  const [clientErr, setClientErr] = useState("");
  const LABELS: Record<string, string> = { name: "o nome", setName: "a coleção", category: "a categoria", price: "o preço", stock: "a quantidade em estoque", compareAt: "o preço original", imageUrl: "a foto" };
  function showField(name: string) {
    const el = formRef.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => el.focus({ preventScroll: true }), 300);
    el.classList.add("!ring-2", "!ring-red-500", "!border-red-500");
    el.addEventListener("input", () => el.classList.remove("!ring-2", "!ring-red-500", "!border-red-500"), { once: true });
  }
  useEffect(() => {
    if (state?.field) showField(state.field);
  }, [state]);
  function checkBeforeSave(e: React.FormEvent<HTMLFormElement>) {
    const empty = [...e.currentTarget.querySelectorAll<HTMLInputElement>("[required]")].find((el) => !String(el.value ?? "").trim());
    if (empty) {
      e.preventDefault();
      setClientErr(`Falta preencher ${LABELS[empty.name] ?? "um campo obrigatório"}.`);
      showField(empty.name);
    } else setClientErr("");
  }
  const [uploading, setUploading] = useState("");
  const isCard = v.kind === "CARTA";

  const bind = (k: keyof CardFormValues) => ({
    name: k,
    value: String(v[k] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value }),
  });

  // versões dessa mesma carta que já estão no estoque (para não cadastrar em dobro)
  type Existing = { id: string; language: string; finish: string; condition: string; number: string; stock: number; priceCents: number };
  const [existing, setExisting] = useState<Existing[]>([]);
  useEffect(() => {
    if (!isCard || (!v.number.trim() && !v.name.trim())) return setExisting([]);
    const t = setTimeout(() => {
      const q = new URLSearchParams({ estoque: "1", name: v.name, set: v.setName, num: v.number });
      fetch(`/api/admin/colecao?${q}`).then((r) => r.json()).then((j) => setExisting(j.variants ?? [])).catch(() => setExisting([]));
    }, 600);
    return () => clearTimeout(t);
  }, [isCard, v.name, v.setName, v.number]);
  const sameVariant = existing.find((e) => e.id !== v.id && variantKey(e) === variantKey(v));

  const [market, setMarket] = useState<{ cents: number; basis?: string; link?: string } | null>(null);
  const [marketMsg, setMarketMsg] = useState("");
  const reqRef = useRef(0);
  const fmt = (c: number) => (c / 100).toFixed(2).replace(".", ",");

  /** Busca o valor de mercado no Brasil (MYP Cards) e preenche o preço se estiver vazio. */
  async function fetchMarket(name: string, number: string, language: string, finish: string, fill: boolean) {
    if (!name.trim()) return;
    const id = ++reqRef.current;
    setMarketMsg("Buscando preço de mercado na MYP…");
    try {
      const q = new URLSearchParams({ myp: name, num: number, idioma: language, finish });
      const j = (await (await fetch(`/api/admin/buscar-carta?${q}`)).json()) as {
        results?: { link: string; price: { cents: number; basis: string } | null }[];
        message?: string;
      };
      if (id !== reqRef.current) return; // chegou uma busca mais nova
      const best = (j.results ?? []).find((c) => c.price);
      if (!best?.price) {
        setMarket(null);
        setMarketMsg(j.message ?? "A MYP não tem oferta dessa carta agora — defina o preço manualmente.");
        return;
      }
      const cents = best.price.cents;
      setMarket({ cents, basis: best.price.basis, link: best.link });
      setMarketMsg("");
      if (fill) setV((prev) => (prev.price ? prev : { ...prev, price: fmt(cents) }));
    } catch {
      if (id === reqRef.current) setMarketMsg("Não deu para consultar a MYP agora.");
    }
  }

  function applyLookup(r: LookupResult) {
    if (r.marketCents) {
      reqRef.current++;
      setMarket({ cents: r.marketCents, basis: r.marketBasis, link: r.marketLink });
      setMarketMsg("");
      setV((prev) => (prev.price ? prev : { ...prev, price: fmt(r.marketCents!) }));
    } else {
      // carta escolhida no TCGdex: procura o preço dela na MYP (nome + número + idioma + variante)
      fetchMarket(r.name, r.number, r.language || v.language, v.finish, true);
    }
    setV((prev) => ({
      ...prev,
      name: r.name || prev.name,
      game: "Pokémon",
      setName: r.setName || prev.setName,
      number: r.number || prev.number,
      rarity: r.rarity || prev.rarity,
      imageUrl: r.imageUrl || prev.imageUrl,
      language: r.language || prev.language,
    }));
  }

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading("Enviando foto…");
    try {
      const res = await uploadImageAction(await shrinkImage(file));
      if (res.url) {
        setV((prev) => ({ ...prev, imageUrl: res.url! }));
        setUploading("Foto enviada ✓");
      } else setUploading(res.error ?? "Não foi possível enviar a foto.");
    } catch {
      setUploading("Não foi possível ler essa imagem. Tente JPG ou PNG.");
    }
    e.target.value = "";
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_220px]">
      <div className="space-y-6">
        {isCard && <CardLookup onPick={applyLookup} defaultLanguage={v.language} />}
        <form ref={formRef} action={action} noValidate onSubmit={checkBeforeSave} className="card grid gap-3 p-5 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">{isCard ? "2. Dados da carta" : "Dados do produto"}</h2>
          {v.id && <input type="hidden" name="id" value={v.id} />}
          <input type="hidden" name="kind" value={v.kind} />
          <input type="hidden" name="game" value={v.game || "Pokémon"} />

          <div className="sm:col-span-2"><label className="label">{isCard ? "Nome da carta" : "Nome do produto"}</label><input className="input" required {...bind("name")} /></div>

          {isCard ? (
            <>
              <div><label className="label">Coleção</label><input className="input" required {...bind("setName")} /></div>
              <div><label className="label">Número</label><input className="input" placeholder="025/165" {...bind("number")} /></div>
              <div><label className="label">Raridade</label><input className="input" {...bind("rarity")} /></div>
              <div><label className="label">Estado</label>
                <select className="input" {...bind("condition")}>{CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
              </div>
              <div><label className="label">Tipo</label>
                <select className="input" {...bind("finish")}>{FINISHES.map((f) => <option key={f} value={f}>{f}</option>)}</select>
              </div>
            </>
          ) : (
            <>
              <div><label className="label">Categoria</label>
                <select className="input" required {...bind("category")}>
                  <option value="">Escolha…</option>
                  {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div><label className="label">Coleção (opcional)</label><input className="input" {...bind("setName")} /></div>
            </>
          )}

          <div><label className="label">Idioma</label>
            <select className="input" {...bind("language")}>{LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.flag} {l.value}</option>)}</select>
          </div>
          <div>
            <label className="label">Preço (R$)</label>
            <input className="input" required inputMode="decimal" placeholder="12,50" {...bind("price")} />
            {isCard && (
              <p className="mt-1 text-xs text-slate-500">
                {market ? (
                  <>
                    Mercado BR: <strong className="text-green-300">R$ {fmt(market.cents)}</strong>
                    {market.basis ? ` (${market.basis})` : ""} ·{" "}
                    <button type="button" className="text-brand underline" onClick={() => setV((prev) => ({ ...prev, price: fmt(market.cents) }))}>usar este preço</button> · fonte{" "}
                    <a href={market.link || "https://mypcards.com"} target="_blank" rel="noreferrer" className="underline">MYP Cards ↗</a> ·{" "}
                  </>
                ) : (
                  marketMsg && <>{marketMsg} · </>
                )}
                {v.name && (
                  <>
                    <a href={ligaUrl(v.name, v.number, v.finish === "Promo" || /promo/i.test(v.rarity))} target="_blank" rel="noreferrer" className="font-semibold text-amber-300 underline">verificar na Liga ↗</a> ·{" "}
                  </>
                )}
                <button type="button" className="text-brand underline" onClick={() => fetchMarket(v.name, v.number, v.language, v.finish, false)}>🔄 preço MYP</button>
                <span className="text-slate-600"> (usa nome, número, idioma e variante preenchidos)</span>
              </p>
            )}
          </div>
          <div><label className="label">Preço original “de” (opcional — mostra desconto)</label><input className="input" inputMode="decimal" placeholder="ex.: 15,00" {...bind("compareAt")} /></div>
          <div>
            <label className="label">{sameVariant && !v.id ? "Quantidade a ACRESCENTAR" : "Estoque"}</label>
            <input className="input" type="number" min={0} required {...bind("stock")} />
            {isCard && sameVariant && !v.id && (
              <p className="mt-1 rounded bg-amber-950/60 p-2 text-xs text-amber-200">
                📦 Esta versão ({v.language} · {v.finish} · {v.condition}) <strong>já tem {sameVariant.stock} no estoque</strong>. Ao salvar, a quantidade digitada será <strong>somada</strong> (total {sameVariant.stock + (Number(v.stock) || 0)}) e o preço atualizado — não cria item duplicado.{" "}
                <a href={`/admin/cartas/${sameVariant.id}`} className="underline">Editar a existente</a>
              </p>
            )}
            {isCard && existing.filter((e) => e.id !== v.id && e.stock > 0 && e !== sameVariant).length > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                Outras versões em estoque:{" "}
                {existing.filter((e) => e.id !== v.id && e.stock > 0 && e !== sameVariant).map((e) => `${e.language} ${e.finish} ${e.condition} ×${e.stock}`).join(" · ")}
              </p>
            )}
            {isCard && !sameVariant && !v.id && (v.number || v.name) && <p className="mt-1 text-xs text-slate-500">📦 Esta versão ainda não está no estoque (0).</p>}
          </div>

          <div className="space-y-2 sm:col-span-2">
            <label className="label">Imagem</label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-outline cursor-pointer text-sm">
                📷 Enviar foto
                <input type="file" accept="image/*" className="hidden" onChange={onPhoto} />
              </label>
              {uploading && <span className="text-sm text-slate-600">{uploading}</span>}
            </div>
            <input className="input" placeholder="…ou cole o link de uma imagem (https://…)" {...bind("imageUrl")} />
          </div>

          <div className="sm:col-span-2"><label className="label">Descrição / observações</label><textarea className="input min-h-20" {...bind("description")} /></div>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="active" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> Mostrar no site
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="featured" checked={v.featured} onChange={(e) => setV({ ...v, featured: e.target.checked })} /> ⭐ Destaque na tela de início
          </label>
          {(clientErr || state?.error) && (
            <p className="sticky bottom-2 z-10 rounded-lg border border-red-500 bg-red-950 p-3 text-sm font-semibold text-red-200 shadow-lg sm:col-span-2">⚠️ {clientErr || state?.error} — o campo está marcado em vermelho.</p>
          )}
          <button className="btn-primary sm:col-span-2" disabled={pending || uploading === "Enviando foto…"}>
            {pending ? "Salvando…" : isCard ? "Salvar carta" : "Salvar produto"}
          </button>
        </form>
      </div>
      <aside className="order-first space-y-2 lg:order-none">
        <p className="text-sm font-semibold text-slate-500">Pré-visualização</p>
        <div className="mx-auto w-40 lg:w-full"><CardImage src={v.imageUrl} alt={v.name} className={isCard ? "" : "object-contain bg-panel"} /></div>
      </aside>
    </div>
  );
}
