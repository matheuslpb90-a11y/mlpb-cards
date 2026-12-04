"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { LiveAuction as Data } from "@/lib/web-auction/view";
import { PushToggle } from "@/components/PushToggle";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const LBL = ["Inicial", "", "Mercado", "", "Comprar agora"];
type Item = Data["items"][number];

function left(ms: number) {
  if (ms <= 0) return "encerrada";
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return d ? `${d}d ${h}h ${m}min` : h ? `${h}h ${m}min` : `${m}min ${String(ss).padStart(2, "0")}s`;
}

export function LiveAuction({ initial }: { initial: Data }) {
  const [data, setData] = useState<Data>(initial);
  const offset = useRef(initial.serverNow - Date.now()); // corrige o relógio do aparelho pelo do servidor
  const [now, setNow] = useState(initial.serverNow);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"todas" | "abertas" | "lidero" | "desejos" | "encerradas">("todas");
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const sp = useSearchParams();
  const openId = sp.get("carta");
  const open = data.items.find((i) => i.id === openId) ?? null;

  const load = useCallback(async () => {
    const r = await fetch(`/api/leilao/${data.auction.code}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const j = (await r.json()) as Data;
    offset.current = j.serverNow - Date.now();
    setData(j);
  }, [data.auction.code]);

  // atualização automática: a cada 4 s com a tela aberta (pausa quando o app está em segundo plano)
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && load(), 4000);
    const v = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", v);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => clearInterval(t);
  }, []);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return data.items.filter((i) => {
      if (t && !`${i.name} ${i.number} ${i.setName}`.toLowerCase().includes(t)) return false;
      if (filter === "abertas") return i.status === "OPEN";
      if (filter === "lidero") return i.youLead || i.youWon;
      if (filter === "desejos") return i.watched;
      if (filter === "encerradas") return i.status !== "OPEN";
      return true;
    });
  }, [data.items, q, filter]);

  const setOpen = (id: string | null) => {
    setMsg({});
    setConfirmIdx(null);
    router.replace(id ? `?carta=${id}` : "?", { scroll: false });
  };

  async function vote(item: Item, idx: number) {
    setBusy(true);
    setMsg({});
    const r = await fetch("/api/leilao/votar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: item.id, priceIndex: idx }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setConfirmIdx(null);
    if (!r.ok) setMsg({ error: j.error ?? "Não foi possível votar." });
    else setMsg({ ok: j.buyNow ? "⚡ Carta sua! O invoice para pagamento foi enviado." : "✅ Voto registrado! Você está liderando." });
    load();
  }

  async function toggleWatch(item: Item) {
    if (!data.me.loggedIn) return router.push(`/entrar?next=/leilao/${data.auction.code}`);
    await fetch("/api/leilao/desejo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: item.id }) });
    load();
  }

  const a = data.auction;
  const status = a.status === "SCHEDULED" ? `Abre em ${left(a.opensAt - now)}` : a.status === "OPEN" ? `Encerra em ${left(a.endsAt - now)}` : a.status === "ENDED" ? "Encerrado" : "Cancelado";

  return (
    <div className="space-y-4">
      <div className="card space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-black">🗳️ {a.title}</h1>
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${a.status === "OPEN" ? "bg-red-600 text-white" : "bg-white/10"}`}>{a.status === "OPEN" ? "● AO VIVO" : status}</span>
          {a.status === "OPEN" && <span className="text-sm text-brand">{status}</span>}
        </div>
        {a.description && <p className="whitespace-pre-line text-sm text-slate-400">{a.description}</p>}
        <details className="text-xs text-slate-400">
          <summary className="cursor-pointer">📜 Como funciona e regras</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Cada carta tem 5 valores. Escolha um valor <b>maior</b> que o atual — quem tiver o maior voto no fim leva.</li>
            <li><b>Comprar agora</b> (o último valor) leva a carta na hora.</li>
            <li><b>Votar é compromisso de compra.</b> O vencedor recebe o invoice e tem até 48 h para pagar (Pix ou cartão).</li>
            <li>Quem não paga no prazo perde a carta e pode ser bloqueado dos próximos leilões.</li>
          </ul>
        </details>
        <PushToggle loggedIn={data.me.loggedIn} next={`/leilao/${a.code}`} compact />
        {!data.me.loggedIn && <p className="text-sm text-amber-300">Para votar, <Link href={`/entrar?next=/leilao/${a.code}`} className="underline">entre na sua conta</Link> (ou crie uma, é rápido).</p>}
        {data.me.loggedIn && !data.me.canVote && <p className="text-sm text-amber-300">Para votar, <Link href={`/completar-cadastro?next=/leilao/${a.code}`} className="underline">complete seu cadastro</Link> (nome completo e WhatsApp).</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(["todas", "abertas", "lidero", "desejos", "encerradas"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1 ${filter === f ? "border-brand bg-brand font-bold text-black" : "border-slate-600"}`}>
            {{ todas: "Todas", abertas: "Abertas", lidero: "Minhas", desejos: "⭐ Desejos", encerradas: "Encerradas" }[f]}
          </button>
        ))}
        <input className="input ml-auto w-48 !py-1" placeholder="Buscar carta…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {shown.map((i) => (
          <button key={i.id} onClick={() => setOpen(i.id)} className={`card relative flex flex-col p-2 text-left transition hover:border-brand ${i.youLead ? "border-green-500" : ""}`}>
            <div className="relative aspect-[63/88] w-full overflow-hidden rounded-lg bg-black/40">
              {i.images[0] ? <img src={i.images[0]} alt={i.name} loading="lazy" className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-3xl">🃏</div>}
              {i.youLead && i.status === "OPEN" && <span className="absolute left-1 top-1 rounded bg-green-600 px-1.5 text-[10px] font-bold text-white">VOCÊ LIDERA</span>}
              {i.youWon && <span className="absolute left-1 top-1 rounded bg-brand px-1.5 text-[10px] font-bold text-black">SUA! 🏆</span>}
              {i.status !== "OPEN" && !i.youWon && <span className="absolute left-1 top-1 rounded bg-black/80 px-1.5 text-[10px] font-bold">{i.status === "SOLD" ? "ARREMATADA" : "ENCERRADA"}</span>}
              {i.watched && <span className="absolute right-1 top-1 text-sm">⭐</span>}
            </div>
            <p className="mt-2 line-clamp-2 text-sm font-semibold leading-tight">{i.name}</p>
            <p className="text-[11px] text-slate-500">{i.number} · {i.condition} · {i.language}</p>
            <p className="mt-auto pt-1 text-sm">{i.currentIndex >= 0 ? <b className="text-brand">{brl(i.prices[i.currentIndex])}</b> : <span className="text-slate-500">Sem lances</span>}</p>
            {i.status === "OPEN" && a.status === "OPEN" && <p className="text-[11px] text-slate-400">⏱ {left(i.endsAt - now)}</p>}
          </button>
        ))}
      </div>
      {!shown.length && <p className="card p-6 text-center text-sm text-slate-500">Nenhuma carta neste filtro.</p>}

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 sm:items-center sm:p-4" onClick={() => setOpen(null)}>
          <div className="card relative max-h-[95vh] w-full max-w-lg overflow-y-auto rounded-b-none p-4 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <button className="absolute right-3 top-2 text-2xl" onClick={() => setOpen(null)} aria-label="Fechar">✕</button>
            <div className="flex snap-x gap-2 overflow-x-auto">
              {(open.images.length ? open.images : [""]).map((src, k) => src
                ? <a key={k} href={src} target="_blank" rel="noreferrer" className="w-full shrink-0 snap-center"><img src={src} alt={open.name} className="mx-auto max-h-[45vh] rounded-lg object-contain" /></a>
                : <div key={k} className="flex h-40 w-full items-center justify-center text-5xl">🃏</div>)}
            </div>
            <h2 className="mt-3 text-xl font-bold leading-tight">{open.name}</h2>
            <p className="text-sm text-slate-400">{[open.setName, open.number].filter(Boolean).join(" · ")}</p>
            <p className="text-sm">{[open.condition, open.language, open.finish !== "Normal" ? open.finish : "", open.firstEdition ? "1ª edição" : ""].filter(Boolean).join(" · ")}</p>
            {open.note && <p className="mt-1 text-xs text-slate-400">{open.note}</p>}
            <p className="mt-1 text-xs text-slate-500">Mercado: {brl(open.marketCents)}{open.marketSource ? ` (${open.marketSource === "myp" ? "MYP" : open.marketSource === "liga" ? "Liga" : "loja"})` : ""}{open.marketUrl && <> · <a href={open.marketUrl} target="_blank" rel="noreferrer" className="underline">conferir ↗</a></>}</p>

            <div className="mt-3 rounded-lg bg-black/40 p-3 text-center">
              {open.currentIndex >= 0 ? <p>Valor atual: <b className="text-2xl text-brand">{brl(open.prices[open.currentIndex])}</b><br /><span className="text-xs text-slate-400">liderando: {open.youLead ? "você 💚" : open.leader}</span></p> : <p className="text-slate-400">Sem lances ainda — seja o primeiro!</p>}
              {open.status === "OPEN" && a.status === "OPEN" ? <p className="mt-1 text-sm">⏱ encerra em <b>{left(open.endsAt - now)}</b></p> : <p className="mt-1 text-sm font-bold">{open.youWon ? "🏆 Esta carta é sua! Veja o invoice em Minha conta → Leilões." : open.status === "SOLD" ? "Arrematada" : a.status === "SCHEDULED" ? `Abre em ${left(a.opensAt - now)}` : "Encerrada"}</p>}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2">
              {open.prices.map((c, idx) => {
                const can = open.status === "OPEN" && a.status === "OPEN" && idx > open.currentIndex && !open.youLead && data.me.canVote;
                const current = idx === open.currentIndex;
                return (
                  <button key={idx} disabled={!can || busy} onClick={() => setConfirmIdx(idx)}
                    className={`flex items-center justify-between rounded-xl border-2 px-4 py-3 text-left font-bold transition ${current ? "border-brand bg-brand/20" : can ? (idx === 4 ? "border-brand bg-brand text-black hover:opacity-90" : "border-slate-500 hover:border-brand") : "border-transparent bg-white/5 text-slate-600"}`}>
                    <span>{idx === 4 ? "⚡ Comprar agora" : LBL[idx] || `Valor ${idx + 1}`}{current ? " · atual" : ""}</span>
                    <span className="text-lg">{brl(c)}</span>
                  </button>
                );
              })}
            </div>
            {open.youLead && open.status === "OPEN" && <p className="mt-2 text-center text-sm text-green-300">Você está liderando esta carta. 💚</p>}
            {msg.ok && <p className="mt-2 rounded bg-green-950/60 p-2 text-center text-sm text-green-300">{msg.ok}</p>}
            {msg.error && <p className="mt-2 rounded bg-red-950/60 p-2 text-center text-sm text-red-300">{msg.error}</p>}

            {confirmIdx !== null && (
              <div className="mt-3 rounded-xl border-2 border-brand p-3 text-center">
                <p className="font-bold">Confirmar voto de {brl(open.prices[confirmIdx])}{confirmIdx === 4 ? " (Comprar agora)" : ""}?</p>
                <p className="text-xs text-slate-400">Votar é compromisso de compra.</p>
                <div className="mt-2 flex justify-center gap-2">
                  <button className="btn-primary" disabled={busy} onClick={() => vote(open, confirmIdx)}>{busy ? "Enviando…" : "Confirmar"}</button>
                  <button className="btn-outline" onClick={() => setConfirmIdx(null)}>Voltar</button>
                </div>
              </div>
            )}

            <button className="mt-3 w-full rounded-lg border px-3 py-2 text-sm" onClick={() => toggleWatch(open)}>{open.watched ? "⭐ Na sua lista de desejos (tirar)" : "☆ Adicionar à lista de desejos — aviso 10 min antes de acabar"}</button>

            {open.history.length > 0 && (
              <div className="mt-3 text-xs">
                <p className="font-semibold">Histórico de votos</p>
                <ul className="mt-1 space-y-0.5 text-slate-400">
                  {open.history.map((h, k) => <li key={k}>{new Date(h.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {h.you ? "você" : h.who} · <b className="text-slate-200">{brl(h.cents)}</b></li>)}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
