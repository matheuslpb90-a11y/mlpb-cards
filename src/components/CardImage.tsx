"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";

// Se a foto não abrir (ex.: imagem oficial que a base de cartas não tem), tenta outros formatos
// e, no fim, mostra o 🃏 em vez do ícone de imagem quebrada.
function alternatives(src: string) {
  const m = /^(https:\/\/assets\.tcgdex\.net\/.+)\/(high|low)\.webp$/.exec(src);
  return m ? [src, `${m[1]}/high.png`, `${m[1]}/high.jpg`, `${m[1]}/low.webp`] : [src];
}

export function CardImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [i, setI] = useState(0);
  const [retry, setRetry] = useState(0);
  const base = src ? alternatives(src) : [];
  // se nenhuma versão abriu (ex.: a base de imagens caiu por um instante), tenta de novo depois de alguns segundos
  const list = retry ? base.map((u) => `${u}${u.includes("?") ? "&" : "?"}r=${retry}`) : base;
  useEffect(() => {
    if (!base.length || i < base.length || retry >= 2) return;
    const t = setTimeout(() => { setRetry((r) => r + 1); setI(0); }, retry ? 15000 : 4000);
    return () => clearTimeout(t);
  }, [i, retry, base.length]);
  const ref = useRef<HTMLImageElement>(null);
  // a foto pode falhar antes da página "ligar" (aí o onError não dispara): confere ao carregar
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) setI((n) => n + 1);
  }, [i]);
  if (i >= list.length)
    return (
      <div className={`flex aspect-[63/88] items-center justify-center rounded-lg bg-gradient-to-br from-brand-light to-slate-100 text-4xl ${className ?? ""}`}>
        🃏
      </div>
    );
  return <img ref={ref} key={list[i]} src={list[i]} alt={alt} loading="lazy" onError={() => setI(i + 1)} className={`aspect-[63/88] w-full rounded-lg object-cover ${className ?? ""}`} />;
}
