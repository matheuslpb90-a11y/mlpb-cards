import Link from "next/link";

const LINKS = [
  ["/admin/japao", "⚙️ Configurações"],
  ["/admin/japao/cotacoes", "💬 Cotações"],
  ["/admin/japao/compra", "➕ Compra manual"],
  ["/admin/japao/itens", "🃏 Itens"],
  ["/admin/japao/pacotes", "📦 Pacotes"],
  ["/admin/japao/clientes", "👥 Clientes"],
  ["/admin/japao/relatorios", "📊 Relatórios"],
];

export default function JpAdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">🇯🇵 MLPB Japão</h1>
        <Link href="/japao" className="text-sm text-brand hover:underline">Ver área do cliente →</Link>
      </div>
      <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 text-sm font-semibold">
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 hover:border-brand">{label}</Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
