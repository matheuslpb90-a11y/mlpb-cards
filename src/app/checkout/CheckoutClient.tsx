"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useCart } from "@/components/CartProvider";
import { formatBRL } from "@/lib/money";
import type { ShippingOption } from "@/lib/shipping";
import { cartMessage, whatsappLink } from "@/lib/whatsapp";
import { checkoutAction, quoteShippingAction } from "../actions";

type Props = {
  demoMode: boolean;
  user: { name: string; email: string; cep: string; address: string } | null;
  wallet?: { credit: number; frete: number };
};

export function CheckoutClient({ user, demoMode, wallet = { credit: 0, frete: 0 } }: Props) {
  const { items, count, subtotalCents, clear, loaded } = useCart();
  const [method, setMethod] = useState<string | null>(null);
  const [options, setOptions] = useState<ShippingOption[]>([]);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [whatsName, setWhatsName] = useState(user?.name ?? "");
  const [useCredit, setUseCredit] = useState(wallet.credit > 0);
  const [useFrete, setUseFrete] = useState(wallet.frete > 0);

  const cartKey = items.map((i) => `${i.cardId}:${i.quantity}`).join(",");
  useEffect(() => {
    if (!user || !loaded || !cartKey) return;
    let cancelled = false;
    setQuoting(true);
    setQuoteError("");
    quoteShippingAction(items.map((i) => ({ cardId: i.cardId, quantity: i.quantity }))).then((res) => {
      if (cancelled) return;
      setQuoting(false);
      setOptions(res.options ?? []);
      setQuoteError(res.error ?? "");
      setMethod((m) => (res.options?.some((o) => o.id === m) ? m : null));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.cep, loaded, cartKey]);
  const shipping = options.find((o) => o.id === method);
  // carteira MLPB: frete grátis e crédito
  const freteApplies = useFrete && wallet.frete > 0 && !!shipping && shipping.priceCents > 0 && shipping.id !== "ACUMULAR";
  const shipCents = freteApplies ? 0 : shipping?.priceCents ?? 0;
  const creditUse = useCredit ? Math.min(wallet.credit, subtotalCents + shipCents) : 0;
  const due = subtotalCents + shipCents - creditUse;

  if (!loaded) return null;
  if (items.length === 0)
    return (
      <div className="card p-10 text-center">
        <p className="mb-4 text-slate-500">Seu carrinho está vazio.</p>
        <Link href="/" className="btn-primary">Ver catálogo</Link>
      </div>
    );

  function pay() {
    if (!method) return setError("Escolha uma forma de envio.");
    setError("");
    startTransition(async () => {
      const res = await checkoutAction(items.map((i) => ({ cardId: i.cardId, quantity: i.quantity })), method, { useCredit, useFreeShipping: freteApplies });
      if (res.error) return setError(res.error);
      if (res.url) {
        clear();
        window.location.href = res.url;
      }
    });
  }

  const waHref = whatsappLink(cartMessage(items, whatsName.trim() || undefined));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Finalizar compra</h1>

      <div className="card p-4">
        <h2 className="mb-2 font-semibold">Seus itens ({count})</h2>
        <ul className="divide-y text-sm">
          {items.map((i) => (
            <li key={i.cardId} className="flex justify-between py-1">
              <span>{i.quantity}x {i.name} <span className="text-slate-500">({i.setName})</span></span>
              <span>{formatBRL(i.priceCents * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex justify-between border-t pt-2 font-bold">
          <span>Subtotal</span><span>{formatBRL(subtotalCents)}</span>
        </div>
        <Link href="/carrinho" className="mt-2 inline-block text-sm text-brand hover:underline">Editar carrinho</Link>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* OPÇÃO 1 — cadastro + pagamento + frete/acumular */}
        <section className="card flex flex-col gap-4 border-2 border-brand/30 p-5">
          <div>
            <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-white">Opção 1</span>
            <h2 className="mt-2 text-lg font-bold">Pagar agora pelo site</h2>
            <p className="text-sm text-slate-600">Crie seu cadastro, escolha o frete (ou acumule) e pague com a InfinitePay: Pix ou cartão.</p>
          </div>

          {!user ? (
            <div className="space-y-2">
              <Link href="/cadastro?next=/checkout" className="btn-primary w-full">Criar cadastro</Link>
              <Link href="/entrar?next=/checkout" className="btn-outline w-full">Já tenho conta — entrar</Link>
            </div>
          ) : (
            <>
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <p className="font-semibold">Entregar para {user.name}</p>
                <p className="text-slate-600">{user.address}</p>
                <Link href="/minha-conta#dados" className="text-xs text-brand hover:underline">Alterar endereço</Link>
              </div>

              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold">Forma de envio</legend>
                {quoting && <p className="text-sm text-slate-500">Calculando frete…</p>}
                {quoteError && <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{quoteError}</p>}
                {!quoting && options.map((o) => (
                  <label key={o.id} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${method === o.id ? "border-brand bg-brand-light" : "border-slate-200"}`}>
                    <input type="radio" name="shipping" checked={method === o.id} onChange={() => setMethod(o.id)} />
                    <span className="flex-1">
                      <span className="flex justify-between font-medium">
                        <span>{o.label}</span>
                        <span>{o.id === "GRATIS" ? "Grátis" : o.priceCents === 0 ? "R$ 0,00 agora" : formatBRL(o.priceCents)}</span>
                      </span>
                      <span className="block text-xs text-slate-600">{o.description}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              {(wallet.credit > 0 || wallet.frete > 0) && (
                <div className="space-y-2 rounded-lg border border-green-700 bg-green-950/30 p-3 text-sm">
                  <p className="font-bold text-green-300">💰 Sua carteira MLPB</p>
                  {wallet.frete > 0 && (
                    <label className="flex items-center gap-2"><input type="checkbox" checked={useFrete} onChange={(e) => setUseFrete(e.target.checked)} /> Usar 1 frete grátis (você tem {wallet.frete}){shipping && shipping.priceCents > 0 && useFrete ? ` — economiza ${formatBRL(shipping.priceCents)}` : ""}</label>
                  )}
                  {wallet.credit > 0 && (
                    <label className="flex items-center gap-2"><input type="checkbox" checked={useCredit} onChange={(e) => setUseCredit(e.target.checked)} /> Usar meu crédito ({formatBRL(wallet.credit)} disponível)</label>
                  )}
                </div>
              )}
              {freteApplies && <div className="flex justify-between text-sm text-green-300"><span>🚚 Frete grátis da carteira</span><span>− {formatBRL(shipping!.priceCents)}</span></div>}
              {creditUse > 0 && <div className="flex justify-between text-sm text-green-300"><span>💰 Crédito MLPB</span><span>− {formatBRL(creditUse)}</span></div>}
              <div className="flex justify-between border-t pt-3 text-lg font-bold">
                <span>{creditUse || freteApplies ? "A pagar" : "Total"}</span>
                <span>{formatBRL(due)}</span>
              </div>

              {error && <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{error}</p>}
              <button className="btn-primary w-full py-3" onClick={pay} disabled={pending || quoting || !method}>
                {pending ? "Gerando pagamento…" : method && due <= 0 ? "Finalizar com meu crédito" : "Pagar com InfinitePay"}
              </button>
              {demoMode && (
                <p className="text-xs text-amber-300">Modo demonstração: a InfinitePay ainda não está configurada (INFINITEPAY_HANDLE).</p>
              )}
            </>
          )}
        </section>

        {/* OPÇÃO 2 — finalizar pelo WhatsApp */}
        <section className="card flex flex-col gap-4 border-2 border-whats/40 p-5">
          <div>
            <span className="rounded-full bg-whats px-2 py-0.5 text-xs font-bold text-white">Opção 2</span>
            <h2 className="mt-2 text-lg font-bold">Finalizar pelo WhatsApp</h2>
            <p className="text-sm text-slate-600">
              Sem cadastro. Enviamos a lista das cartas que você escolheu para o WhatsApp da MLPB Cards e você combina o pagamento e o envio direto com a loja.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="wname">Seu nome (opcional)</label>
            <input id="wname" className="input" value={whatsName} onChange={(e) => setWhatsName(e.target.value)} placeholder="Como podemos te chamar?" />
          </div>
          <a href={waHref} target="_blank" rel="noreferrer" className="btn-whats mt-auto w-full py-3">
            Finalizar compra no WhatsApp
          </a>
          <p className="text-xs text-slate-500">As cartas ficam no seu carrinho até você esvaziá-lo.</p>
        </section>
      </div>
    </div>
  );
}
