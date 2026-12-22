"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { formatPct, formatReais, formatYen, JP_CONDITION_LABEL, JP_CONDITIONS, JP_DELIVERY, JP_DELIVERY_LABEL, parseDecimal } from "@/lib/jp/format";
import { deliverAction, manualPurchaseAction, openListAction, quoteRequestAction, saveJpConfigAction, setCostsAction, shipJapanAction, updateItemAction } from "./actions";

type State = { error?: string; ok?: boolean } | undefined;

function Msg({ state, ok = "Salvo!" }: { state: State; ok?: string }) {
  if (state?.error) return <p className="rounded bg-red-950/60 p-2 text-sm text-red-300">{state.error}</p>;
  if (state?.ok) return <p className="rounded bg-green-950/60 p-2 text-sm text-green-300">{ok}</p>;
  return null;
}

const reais = (c: number) => (c ? (c / 100).toFixed(2).replace(".", ",") : "");

// ───────── Configurações ─────────
export function ConfigForm({ cfg }: { cfg: { rate: number; buyerPct: number; marketPct: number; minMarginPct: number; costPerGram: number; pixKey: string; motoArea: string; sellerName: string; sellerDoc: string; sellerAddress: string; sellerEmail: string; cardOn: boolean; cardFeePct: number } }) {
  const [state, action, pending] = useActionState(saveJpConfigAction, undefined);
  const n = (v: number) => String(v).replace(".", ",");
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Câmbio (R$ por ¥1)</label><input name="rate" defaultValue={n(cfg.rate)} className="input" inputMode="decimal" required /></div>
        <div><label className="label">Taxa da compradora (%)</label><input name="buyerPct" defaultValue={n(cfg.buyerPct)} className="input" inputMode="decimal" required /></div>
        <div><label className="label">Percentual MLPB sobre a menor referência (%)</label><input name="marketPct" defaultValue={n(cfg.marketPct)} className="input" inputMode="decimal" required /></div>
        <div><label className="label">Margem mínima sobre o custo (%)</label><input name="minMarginPct" defaultValue={n(cfg.minMarginPct)} className="input" inputMode="decimal" required /></div>
        <div><label className="label">Frete internacional estimado por grama (R$) — só estimativa da caixa</label><input name="costPerGram" defaultValue={n(cfg.costPerGram)} className="input" inputMode="decimal" required /></div>
        <div><label className="label">Chave Pix</label><input name="pixKey" defaultValue={cfg.pixKey} className="input" /></div>
        <div className="sm:col-span-3"><label className="label">Onde a entrega por moto (Uber) atende — o cliente vê</label><input name="motoArea" defaultValue={cfg.motoArea} className="input" placeholder="ex.: Goiânia e Aparecida de Goiânia" /></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="cardOn" defaultChecked={cfg.cardOn} /> Aceitar cartão de crédito (InfinitePay), com a taxa paga pelo comprador</label>
        <div><label className="label">Taxa do cartão para o comprador (%)</label><input name="cardFeePct" defaultValue={n(cfg.cardFeePct)} className="input" inputMode="decimal" /></div>
        <p className="text-sm font-semibold sm:col-span-3">Identificação nos Termos (exigida por lei no comércio eletrônico)</p>
        <div><label className="label">Nome ou razão social</label><input name="sellerName" defaultValue={cfg.sellerName} className="input" /></div>
        <div><label className="label">CPF ou CNPJ</label><input name="sellerDoc" defaultValue={cfg.sellerDoc} className="input" /></div>
        <div><label className="label">E-mail de atendimento</label><input name="sellerEmail" defaultValue={cfg.sellerEmail} className="input" type="email" /></div>
        <div className="sm:col-span-3"><label className="label">Endereço</label><input name="sellerAddress" defaultValue={cfg.sellerAddress} className="input" placeholder="Rua, número, bairro, cidade/UF, CEP" /></div>
      </div>
      <Msg state={state} ok="Configurações salvas. Valem para as próximas cotações." />
      <button className="btn-primary" disabled={pending}>{pending ? "Salvando…" : "Salvar configurações"}</button>
    </form>
  );
}

// ───────── Campos de preço com prévia (calculada no servidor) ─────────
type Preview = {
  yenCents: number; buyerFeeCents: number; costCents: number; refCents: number; marketCents: number; minCents: number; priceCents: number; floorUsed: boolean;
  finalCents: number; saving: { cents: number; pct: number }; finalProfitCents: number; finalProfitPct: number;
};

export function PriceFields({ d = {} }: { d?: Partial<Record<"yen" | "weightG" | "myp" | "mypLink" | "liga" | "ligaLink" | "override" | "jpLink", string>> }) {
  const [v, setV] = useState({ yen: d.yen ?? "", weightG: d.weightG ?? "", myp: d.myp ?? "", liga: d.liga ?? "", override: d.override ?? "" });
  const [p, setP] = useState<Preview>();
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!v.yen && !v.myp && !v.liga) return setP(undefined);
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/japao/preco?${new URLSearchParams(v)}`, { signal: ctl.signal, cache: "no-store" });
        const r = (await res.json()) as { r?: Preview; error?: string };
        setErr(r.error ?? "");
        setP(r.r);
      } catch {}
    }, 400);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [v]);
  const bind = (k: keyof typeof v) => ({ name: k, value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }) });
  const row = (k: string, val: string, cls = "") => (
    <div className={`flex justify-between gap-3 ${cls}`}><span>{k}</span><span className="tabular-nums">{val}</span></div>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div><label className="label">Preço em ienes</label><input {...bind("yen")} className="input" inputMode="numeric" placeholder="¥" required /></div>
        <div><label className="label">Peso (g) — para o frete</label><input {...bind("weightG")} className="input" inputMode="numeric" /></div>
        <div className="col-span-2"><label className="label">Link no Japão (Mercari etc.)</label><input name="jpLink" defaultValue={d.jpLink} className="input" type="url" /></div>
        <div><label className="label">Preço MYP Cards (R$)</label><input {...bind("myp")} className="input" inputMode="decimal" /></div>
        <div><label className="label">Link MYP</label><input name="mypLink" defaultValue={d.mypLink} className="input" type="url" /></div>
        <div><label className="label">Preço Liga Pokémon (R$)</label><input {...bind("liga")} className="input" inputMode="decimal" /></div>
        <div><label className="label">Link Liga</label><input name="ligaLink" defaultValue={d.ligaLink} className="input" type="url" /></div>
      </div>
      {err && <p className="text-sm text-red-300">{err}</p>}
      {p && (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-100 p-3 text-sm sm:grid-cols-2">
          <div className="space-y-0.5 text-slate-600">
            <p className="font-semibold text-slate-900">Custo</p>
            {row(`${formatYen(Number(v.yen.replace(/\D/g, "")) || 0)} × câmbio`, formatReais(p.yenCents))}
            {row("Taxa da compradora", formatReais(p.buyerFeeCents))}
            {row("Custo do item", formatReais(p.costCents), "font-semibold text-slate-900")}
            <p className="pt-1 text-xs">Frete é cobrado à parte no envio; imposto o cliente paga aos Correios.</p>
          </div>
          <div className="space-y-0.5 text-slate-600">
            <p className="font-semibold text-slate-900">Preço</p>
            {row("Menor referência", p.refCents ? formatReais(p.refCents) : "—")}
            {row("Preço pelo mercado", formatReais(p.marketCents))}
            {row("Preço mínimo (margem)", formatReais(p.minCents))}
            {row("Preço calculado", formatReais(p.priceCents), "font-semibold text-slate-900")}
          </div>
          {p.floorUsed && !v.override && <p className="rounded border border-amber-700 bg-amber-950/60 p-2 text-amber-200 sm:col-span-2">⚠️ Trava de preço mínimo usada: o preço pelo mercado ficou abaixo do custo + margem mínima.</p>}
          <div className="space-y-1 border-t border-slate-300 pt-2 sm:col-span-2">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-40"><label className="label">Preço final manual (opcional)</label><input {...bind("override")} className="input" inputMode="decimal" placeholder={reais(p.priceCents)} /></div>
              <div className="text-base">
                <p>Preço final: <strong className="text-brand">{formatReais(p.finalCents)}</strong></p>
                <p className={p.finalProfitCents < 0 ? "text-red-300" : "text-green-300"}>Lucro estimado: {formatReais(p.finalProfitCents)} ({formatPct(p.finalProfitPct)})</p>
              </div>
            </div>
            <p className="text-slate-500">O cliente verá: {formatReais(p.finalCents)}{p.saving.cents > 0 ? ` · “Você economiza ${formatReais(p.saving.cents)} (${p.saving.pct}%)”` : " (sem economia a mostrar)"}</p>
          </div>
        </div>
      )}
      {!p && <input type="hidden" name="override" value={v.override} />}
    </div>
  );
}

function ItemBasics({ d = {}, nameField = "name" }: { d?: { name?: string; condition?: string; quantity?: number; photo?: string }; nameField?: string }) {
  const [photo, setPhoto] = useState(d.photo ?? "");
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2"><label className="label">Nome do item</label><input name={nameField} defaultValue={d.name} className="input" required /></div>
        <div>
          <label className="label">Condição</label>
          <select name="condition" defaultValue={d.condition ?? "NM"} className="input">
            {JP_CONDITIONS.map((c) => <option key={c} value={c}>{JP_CONDITION_LABEL[c]}</option>)}
          </select>
        </div>
        <div><label className="label">Qtd. de cartas</label><input name="quantity" defaultValue={d.quantity ?? 1} className="input" inputMode="numeric" /></div>
      </div>
      <ImageUploadField name="photo" label="Foto" value={photo} onChange={setPhoto} maxSide={1200} />
    </div>
  );
}

// ───────── Cotação ─────────
export function QuoteForm({ id, d }: { id: string; d?: { title: string; condition: string; quantity: number; photo: string; quoteNote: string; yen: number; weightG: number; mypCents: number; mypLink: string; ligaCents: number; ligaLink: string; jpLink: string; priceCents: number; priceOverride: boolean } }) {
  const [state, action, pending] = useActionState(quoteRequestAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <ItemBasics nameField="title" d={d && { name: d.title, condition: d.condition, quantity: d.quantity, photo: d.photo }} />
      <PriceFields d={d && { yen: d.yen ? String(d.yen) : "", weightG: d.weightG ? String(d.weightG) : "", myp: reais(d.mypCents), mypLink: d.mypLink, liga: reais(d.ligaCents), ligaLink: d.ligaLink, jpLink: d.jpLink, override: d.priceOverride ? reais(d.priceCents) : "" }} />
      <div><label className="label">Mensagem para o cliente (opcional — não coloque custo nem referências)</label><input name="quoteNote" defaultValue={d?.quoteNote} className="input" /></div>
      <Msg state={state} ok="Cotação enviada ao cliente ✓" />
      <button className="btn-primary" disabled={pending}>{pending ? "Enviando…" : d?.priceCents ? "Atualizar cotação" : "Enviar cotação"}</button>
    </form>
  );
}

// ───────── Compra manual ─────────
export function ManualForm({ customers }: { customers: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(manualPurchaseAction, undefined);
  const [k, setK] = useState(0);
  const ref = useRef(state);
  useEffect(() => {
    if (state?.ok && ref.current !== state) setK((x) => x + 1);
    ref.current = state;
  }, [state]);
  return (
    <div className="space-y-3">
    <form key={k} action={action} className="space-y-3">
      <div>
        <label className="label">Cliente</label>
        <select name="userId" className="input" required defaultValue="">
          <option value="" disabled>Escolha…</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </div>
      <ItemBasics />
      <PriceFields />
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="paid" className="h-4 w-4 accent-[#ff7a00]" /> Pagamento já confirmado</label>
        <label className="flex items-center gap-2">Status: <select name="status" className="input w-auto py-1"><option value="COMPRADO">Comprado</option><option value="A_CAMINHO">A caminho do fornecedor</option><option value="ARMAZEM">Chegou no fornecedor (só se pago)</option></select></label>
      </div>
      <div><label className="label">Observação interna</label><input name="note" className="input" /></div>
      <button className="btn-primary" disabled={pending}>{pending ? "Salvando…" : "Lançar compra"}</button>
    </form>
    <Msg state={state} ok="Compra lançada ✓ O formulário foi limpo para a próxima." />
    </div>
  );
}

// ───────── Editar item ─────────
export function ItemEditForm({ it }: { it: { id: string; name: string; condition: string; quantity: number; photo: string; weightG: number; priceCents: number; mypCents: number; mypLink: string; ligaCents: number; ligaLink: string; note: string } }) {
  const [state, action, pending] = useActionState(updateItemAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={it.id} />
      <ItemBasics d={it} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div><label className="label">Peso (g)</label><input name="weightG" defaultValue={it.weightG} className="input" inputMode="numeric" /></div>
        <div><label className="label">Preço final (R$)</label><input name="price" defaultValue={reais(it.priceCents)} className="input" inputMode="decimal" required /></div>
        <div><label className="label">MYP (R$)</label><input name="myp" defaultValue={reais(it.mypCents)} className="input" inputMode="decimal" /></div>
        <div><label className="label">Liga (R$)</label><input name="liga" defaultValue={reais(it.ligaCents)} className="input" inputMode="decimal" /></div>
        <div className="col-span-2"><label className="label">Link MYP</label><input name="mypLink" defaultValue={it.mypLink} className="input" /></div>
        <div className="col-span-2"><label className="label">Link Liga</label><input name="ligaLink" defaultValue={it.ligaLink} className="input" /></div>
      </div>
      <div><label className="label">Observação interna</label><input name="note" defaultValue={it.note} className="input" /></div>
      <Msg state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Salvando…" : "Salvar item"}</button>
    </form>
  );
}

// ───────── Lista de envio ─────────
export function OpenListForm({ suggested }: { suggested: string }) {
  const [state, action, pending] = useActionState(openListAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <div><label className="label">Fecha em (horário de Brasília)</label><input type="datetime-local" name="closesAt" defaultValue={suggested} className="input py-1" required /></div>
      <button className="btn-primary py-1.5" disabled={pending}>{pending ? "Abrindo…" : "Abrir lista de envio da semana"}</button>
      <div className="w-full"><Msg state={state} ok="Lista aberta: os clientes já veem o aviso." /></div>
    </form>
  );
}

// ───────── Caixa ─────────
export function ShipJapanForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(shipJapanAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <input type="hidden" name="id" value={id} />
      <div><label className="label">Rastreio internacional</label><input name="tracking" className="input py-1 uppercase" required /></div>
      <button className="btn-primary py-1.5" disabled={pending}>{pending ? "Salvando…" : "Saiu do Japão (A caminho do Brasil)"}</button>
      <div className="w-full"><Msg state={state} ok="Caixa a caminho do Brasil ✓" /></div>
    </form>
  );
}

type CostCustomer = { userId: string; name: string; weightG: number; valueYen: number; delivery: string; national: number };
const toCents = (v: string) => Math.round((parseDecimal(v) ?? 0) * 100);

/** Frete internacional + imposto reais e o frete nacional de cada cliente; mostra o rateio antes de gerar. */
export function CostsForm({ id, freight, tax, estimate, customers }: { id: string; freight: number; tax: number; estimate: number; customers: CostCustomer[] }) {
  const [state, action, pending] = useActionState(setCostsAction, undefined);
  const [f, setF] = useState(reais(freight));
  const [t, setT] = useState(reais(tax));
  const [nat, setNat] = useState<Record<string, string>>(() => Object.fromEntries(customers.map((c) => [c.userId, reais(c.national)])));
  const [del, setDel] = useState<Record<string, string>>(() => Object.fromEntries(customers.map((c) => [c.userId, c.delivery])));
  const split = (total: number, base: number[]) => {
    const sum = base.reduce((a, b) => a + b, 0);
    return base.map((b) => (sum > 0 ? Math.round((total * b) / sum) : Math.round(total / base.length)));
  };
  const fp = split(toCents(f), customers.map((c) => c.weightG));
  const tp = split(toCents(t), customers.map((c) => c.valueYen));
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap gap-3">
        <div><label className="label">Frete internacional real (R$)</label><input name="freight" value={f} onChange={(e) => setF(e.target.value)} placeholder={reais(estimate)} className="input py-1" inputMode="decimal" required /></div>
        <div><label className="label">Imposto pago aos Correios (R$)</label><input name="tax" value={t} onChange={(e) => setT(e.target.value)} className="input py-1" inputMode="decimal" /></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr><th className="p-1">Cliente</th><th className="p-1">Peso</th><th className="p-1">Frete intl.</th><th className="p-1">Imposto</th><th className="p-1">Entrega</th><th className="p-1">Frete nacional (R$)</th><th className="p-1">Total</th></tr>
          </thead>
          <tbody>
            {customers.map((c, k) => (
              <tr key={c.userId} className="border-t border-slate-200">
                <td className="p-1">{c.name}</td>
                <td className="p-1">{c.weightG} g</td>
                <td className="p-1 tabular-nums">{formatReais(fp[k])}</td>
                <td className="p-1 tabular-nums">{formatReais(tp[k])}</td>
                <td className="p-1">
                  <select name={`delivery_${c.userId}`} value={del[c.userId]} onChange={(e) => setDel({ ...del, [c.userId]: e.target.value })} className="input py-1 text-xs">
                    {JP_DELIVERY.map((d) => <option key={d} value={d}>{JP_DELIVERY_LABEL[d]}</option>)}
                  </select>
                </td>
                <td className="p-1"><input name={`national_${c.userId}`} value={nat[c.userId]} onChange={(e) => setNat({ ...nat, [c.userId]: e.target.value })} placeholder="0,00" className="input w-24 py-1 text-xs" inputMode="decimal" /></td>
                <td className="p-1 font-semibold tabular-nums">{formatReais(fp[k] + tp[k] + toCents(nat[c.userId] ?? ""))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Frete internacional dividido pelo peso; imposto dividido pelo valor declarado dos itens de cada cliente. (Prévia arredondada; o valor final fecha no centavo.)</p>
      <Msg state={state} ok="Cobranças geradas: cada cliente já vê o valor e o Pix." />
      <button className="btn-primary" disabled={pending}>{pending ? "Salvando…" : freight || tax ? "Atualizar cobranças" : "Gerar cobranças"}</button>
    </form>
  );
}

/** Enviar para o cliente (Correios pede rastreio), marcar entregue ou voltar um passo. */
export function DeliverForm({ id, step, delivery, label }: { id: string; step: "enviar" | "entregue" | "voltar"; delivery: string; label: string }) {
  const [state, action, pending] = useActionState(deliverAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="step" value={step} />
      {step === "enviar" && delivery === "CORREIOS" && <input name="tracking" placeholder="Rastreio Correios" className="input w-40 py-1 text-xs uppercase" required />}
      <button className={`${step === "voltar" ? "text-xs text-slate-500 underline" : "btn-outline px-2 py-1 text-xs"}`} disabled={pending}>{pending ? "…" : label}</button>
      {state?.error && <span className="text-xs text-red-300">{state.error}</span>}
    </form>
  );
}
