"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useCart } from "./CartProvider";
import { CardImage } from "./CardImage";
import { WhatsIcon } from "./SocialIcons";
import { formatBRL } from "@/lib/money";
import { cartMessage, whatsappLink } from "@/lib/whatsapp";

const NAME_KEY = "mlpb_customer_name";
const PAYMENTS = ["Pix", "Cartão"];

/** Gaveta do carrinho: itens, barra até o frete grátis, guardar na caixa ou enviar, e finalizar. */
export function CartDrawer({ freeShippingCents }: { freeShippingCents: number }) {
  const { items, count, subtotalCents, setQuantity, remove, open, setOpen } = useCart();
  const [name, setName] = useState("");
  const [delivery, setDelivery] = useState<"guardar" | "enviar">("guardar");
  const [payment, setPayment] = useState(PAYMENTS[0]);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try { setName(localStorage.getItem(NAME_KEY) ?? ""); } catch {}
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  const saveName = (v: string) => {
    setName(v);
    try { localStorage.setItem(NAME_KEY, v); } catch {}
  };

  const missing = Math.max(0, freeShippingCents - subtotalCents);
  const pct = freeShippingCents ? Math.min(100, Math.round((subtotalCents / freeShippingCents) * 100)) : 100;
  const waHref = whatsappLink(
    cartMessage(
      items.map((i) => ({ name: i.name, setName: i.setName, quantity: i.quantity, priceCents: i.priceCents })),
      name.trim() || undefined,
      { delivery: delivery === "guardar" ? "Guardar na minha caixa" : "Envio imediato (calcular frete)", payment },
    ),
  );
  const close = () => setOpen(false);
  const opt = (on: boolean) =>
    `rounded-xl border px-3 py-2.5 text-left transition ${on ? "border-brand bg-brand-light text-white" : "border-slate-200 bg-slate-50 hover:border-slate-300"}`;

  return (
    <div className={`fixed inset-0 z-50 ${open ? "" : "pointer-events-none"}`} inert={!open}>
      <div className={`absolute inset-0 bg-black/70 transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`} onClick={close} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Carrinho"
        className={`absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col border-l border-slate-200 bg-panel shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-bold">🛒 Carrinho</h2>
          <button ref={closeRef} type="button" onClick={close} className="rounded-lg px-2 py-1 text-xl text-slate-500 hover:bg-slate-100 hover:text-white" aria-label="Fechar">×</button>
        </header>

        {freeShippingCents > 0 && items.length > 0 && (
          <div className="border-b border-slate-200 px-5 py-3 text-sm">
            {missing > 0 ? (
              <p>Faltam <b>{formatBRL(missing)}</b> na sua caixa para o <b className="text-brand">frete grátis</b>.</p>
            ) : (
              <p className="font-bold text-brand">Frete grátis liberado.</p>
            )}
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-brand-amber to-brand transition-[width] duration-500" style={{ width: `${Math.max(pct, 4)}%` }} />
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <p className="text-slate-500">Seu carrinho está vazio.</p>
            <Link href="/catalogo?tipo=cartas" onClick={close} className="btn-primary">Ver cartas</Link>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <ul className="space-y-3">
                {items.map((i) => (
                  <li key={i.cardId} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="w-11 shrink-0"><CardImage src={i.imageUrl} alt={i.name} /></div>
                    <div className="min-w-0 flex-1">
                      <Link href={`/cartas/${i.cardId}`} onClick={close} className="line-clamp-2 text-sm font-semibold leading-snug hover:underline">
                        {i.name}{i.setName ? ` · ${i.setName}` : ""}
                      </Link>
                      <p className="mt-0.5 text-sm font-semibold text-brand">{formatBRL(i.priceCents)} <span className="font-normal text-slate-500">un.</span></p>
                    </div>
                    <div className="flex items-center rounded-lg border border-slate-300">
                      <button type="button" className="px-2.5 py-1 text-slate-500 hover:text-white" onClick={() => setQuantity(i.cardId, i.quantity - 1)} aria-label={`Diminuir ${i.name}`}>−</button>
                      <span className="w-6 text-center text-sm font-semibold">{i.quantity}</span>
                      <button type="button" className="px-2.5 py-1 text-slate-500 hover:text-white disabled:opacity-30" disabled={i.quantity >= i.stock} onClick={() => setQuantity(i.cardId, i.quantity + 1)} aria-label={`Aumentar ${i.name}`}>+</button>
                    </div>
                    <button type="button" onClick={() => remove(i.cardId)} className="rounded-lg px-1.5 py-1 text-slate-500 hover:text-red-300" aria-label={`Remover ${i.name}`}>🗑</button>
                  </li>
                ))}
              </ul>

              <div className="border-t border-slate-200 pt-4">
                <label className="label" htmlFor="cx-nome">Seu nome / apelido (opcional)</label>
                <input id="cx-nome" className="input" placeholder="Ex.: mesmo nome usado no grupo" value={name} onChange={(e) => saveName(e.target.value)} />
              </div>

              <fieldset>
                <legend className="label">Entrega</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ["guardar", "Guardar na caixa", "Junte e pague um frete só"],
                    ["enviar", "Envio imediato", "Calcular frete"],
                  ] as const).map(([k, t, d]) => (
                    <button key={k} type="button" aria-pressed={delivery === k} onClick={() => setDelivery(k)} className={opt(delivery === k)}>
                      <span className="block text-sm font-semibold">{t}</span>
                      <span className="block text-xs text-slate-500">{d}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="label">Pagamento (pelo WhatsApp)</legend>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENTS.map((p) => (
                    <button key={p} type="button" aria-pressed={payment === p} onClick={() => setPayment(p)} className={`${opt(payment === p)} text-center text-sm font-semibold`}>{p}</button>
                  ))}
                </div>
              </fieldset>
            </div>

            <footer className="space-y-3 border-t border-slate-200 px-5 py-4">
              <div className="flex items-baseline justify-between">
                <span className="text-slate-500">Subtotal ({count} {count === 1 ? "item" : "itens"})</span>
                <span className="text-xl font-bold">{formatBRL(subtotalCents)}</span>
              </div>
              <Link href="/checkout" onClick={close} className="btn-primary w-full py-3">Pagar pelo site (Pix ou cartão)</Link>
              <a href={waHref} target="_blank" rel="noreferrer" className="btn-whats w-full py-3"><WhatsIcon /> Fechar pedido no WhatsApp</a>
              <Link href="/carrinho" onClick={close} className="block text-center text-xs text-slate-500 hover:underline">Ver carrinho completo</Link>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
