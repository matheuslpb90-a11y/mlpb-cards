"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/japao", label: "Comprar", icon: "🛒" },
  { href: "/japao/pedidos", label: "Pedidos", icon: "📦" },
  { href: "/japao/envios", label: "Envios", icon: "✈️" },
  { href: "/japao/dados", label: "Dados", icon: "👤" },
];

/** Abas do MLPB Japão: barra fixa embaixo no celular, abas no topo no computador. */
export function JpTabBar() {
  const path = usePathname();
  const active = (href: string) => (href === "/japao" ? path === "/japao" : path.startsWith(href));
  return (
    <>
      <nav className="card hidden gap-1 p-1 text-sm font-semibold md:flex">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={`flex-1 rounded-lg px-3 py-2 text-center ${active(t.href) ? "bg-brand text-gray-950" : "hover:bg-slate-100"}`}>
            {t.icon} {t.label}
          </Link>
        ))}
      </nav>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-black/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={`flex flex-col items-center gap-0.5 py-2 text-xs font-semibold ${active(t.href) ? "text-brand" : "text-slate-500"}`}>
            <span className="text-lg leading-none">{t.icon}</span>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
