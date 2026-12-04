"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const b64 = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};
const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Liga/desliga as notificações no celular (te cobriram, você venceu, lembretes) — chegam mesmo com a tela bloqueada. */
export function PushToggle({ loggedIn, next = "/minha-conta/leiloes", compact = false }: { loggedIn: boolean; next?: string; compact?: boolean }) {
  const [state, setState] = useState<"loading" | "unsupported" | "ios-install" | "denied" | "off" | "on">("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!ok) return setState(isIos() && !standalone() ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    setBusy(true);
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const { publicKey } = await (await fetch("/api/push")).json();
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) }));
      const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON() }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "erro");
      setState("on");
      setMsg("Pronto! Mandamos uma notificação de teste. 🔔");
    } catch (e) {
      setMsg(`Não deu para ativar: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    setState("off");
    setBusy(false);
  }

  if (state === "loading" || state === "unsupported") return null;
  const box = compact ? "flex flex-wrap items-center gap-2 text-sm" : "card flex flex-wrap items-center gap-3 p-3 text-sm";
  if (!loggedIn)
    return <div className={box}><span>🔔 Receba no celular quando cobrirem seu lance.</span><Link href={`/entrar?next=${encodeURIComponent(next)}`} className="btn-outline px-3 py-1 text-sm">Entrar para ativar</Link></div>;
  if (state === "ios-install")
    return (
      <div className={box}>
        <span>🔔 No iPhone, as notificações funcionam com o site instalado como app: toque em <b>Compartilhar ⬆︎</b> → <b>Adicionar à Tela de Início</b> e abra pelo ícone da MLPB.</span>
      </div>
    );
  if (state === "denied")
    return <div className={box}><span>🔕 As notificações estão bloqueadas neste aparelho. Libere nas configurações do navegador/celular para o site da MLPB e recarregue a página.</span></div>;
  return (
    <div className={box}>
      <span className="flex-1">{state === "on" ? "🔔 Notificações ligadas neste aparelho — você recebe quando cobrirem seu lance, quando vencer uma carta e os lembretes de pagamento." : "🔔 Quer saber na hora (mesmo com o celular bloqueado) quando cobrirem seu lance?"}</span>
      {state === "on"
        ? <button className="btn-outline px-3 py-1 text-sm" disabled={busy} onClick={disable}>Desligar</button>
        : <button className="btn-primary px-3 py-1 text-sm" disabled={busy} onClick={enable}>{busy ? "Ativando…" : "Ativar notificações"}</button>}
      {msg && <span className="w-full text-xs text-green-300">{msg}</span>}
    </div>
  );
}
