import { formatReais } from "@/lib/jp/format";

// Componentes visuais do MLPB Japão. O cliente só vê preço final, referências de mercado e economia.

/** Preç/** Valor MLPB em destaque e o selo verde de economia. */
export function PriceTag({ priceCents, savingsCents, savingsPct, done = false, size = "lg" }: { priceCents: number; savingsCents: number; savingsPct: number; done?: boolean; size?: "lg" | "md" }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={`font-extrabold text-brand ${size === "lg" ? "text-2xl" : "text-lg"}`}>{formatReais(priceCents)}</span>
      {savingsCents > 0 && <SavingBadge cents={savingsCents} pct={savingsPct} done={done} />}
    </div>
  );
}

export function SavingBadge({ cents, pct, done = false }: { cents: number; pct: number; done?: boolean }) {
  return (
    <span className="rounded-full border border-green-800 bg-green-950/70 px-2 py-0.5 text-xs font-bold text-green-300">
      {done ? "Você economizou" : "Você economiza"} {formatReais(cents)} <span className="opacity-80">({pct}%)</span>
    </span>
  );
}

const TONE: Record<string, string> = {
  amber: "border-amber-700 bg-amber-950/60 text-amber-200",
  green: "border-green-800 bg-green-950/60 text-green-300",
  red: "border-red-900 bg-red-950/60 text-red-300",
  blue: "border-sky-800 bg-sky-950/60 text-sky-300",
  gray: "border-slate-300 bg-slate-100 text-slate-700",
  orange: "border-brand bg-brand-light text-brand-amber",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof TONE; children: React.ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${TONE[tone]}`}>{children}</span>;
}

export const REQUEST_TONE: Record<string, keyof typeof TONE> = { AGUARDANDO: "amber", COTADO: "orange", ACEITO: "green", RECUSADO: "red" };
export const ITEM_TONE: Record<string, keyof typeof TONE> = { COMPRADO: "gray", A_CAMINHO: "amber", ARMAZEM: "blue", NA_LISTA: "blue", ENVIADO: "orange", NO_BRASIL: "orange", SAIU: "amber", ENTREGUE: "green" };
export const PKG_TONE: Record<string, keyof typeof TONE> = { ABERTO: "blue", ENVIADO: "orange", NO_BRASIL: "orange", COBRANDO: "amber", ENTREGUE: "green" };
export const DELIVERY_TONE: Record<string, keyof typeof TONE> = { PENDENTE: "amber", ENVIADO: "orange", ENTREGUE: "green" };

export function JpPhoto({ src, alt = "", className = "h-20 w-20" }: { src?: string; alt?: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={`${className} shrink-0 rounded-lg bg-slate-100 object-cover`} loading="lazy" />
  ) : (
    <div className={`${className} flex shrink-0 items-center justify-center rounded-lg bg-slate-100 text-2xl`}>🇯🇵</div>
  );
}

/** Linha do tempo: Comprado → … → Chegou no fornecedor → Na lista → A caminho do Brasil → Chegou na MLPB → Enviado para você → Entregue. */
export function Timeline({ status }: { status: string }) {
  const steps = [
    ["COMPRADO", "Comprado"],
    ["A_CAMINHO", "A caminho do fornecedor"],
    ["ARMAZEM", "Chegou no fornecedor"],
    ["NA_LISTA", "Na lista de envio"],
    ["ENVIADO", "A caminho do Brasil"],
    ["NO_BRASIL", "Chegou na MLPB"],
    ["SAIU", "Enviado para você"],
    ["ENTREGUE", "Entregue"],
  ];
  const s = status === "ABERTO" ? "NA_LISTA" : status === "COBRANDO" ? "NO_BRASIL" : status; // status da caixa
  const at = Math.max(0, steps.findIndex(([k]) => k === s));
  return (
    <ol className="grid grid-cols-8 gap-0.5 text-center text-[10px] leading-tight sm:text-[11px]">
      {steps.map(([k, label], i) => (
        <li key={k} className="flex flex-col items-center gap-1">
          <div className="flex w-full items-center">
            <span className={`h-0.5 flex-1 ${i === 0 ? "opacity-0" : i <= at ? "bg-brand" : "bg-slate-300"}`} />
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${i <= at ? "bg-brand text-gray-950" : "bg-slate-200 text-slate-500"} ${i === at ? "ring-4 ring-brand/30" : ""}`}>{i < at ? "✓" : i + 1}</span>
            <span className={`h-0.5 flex-1 ${i === steps.length - 1 ? "opacity-0" : i < at ? "bg-brand" : "bg-slate-300"}`} />
          </div>
          <span className={`hidden sm:block ${i <= at ? "font-semibold text-slate-900" : "text-slate-500"}`}>{label}</span>
        </li>
      ))}
      <li className="col-span-8 pt-1 text-center text-xs font-semibold text-slate-900 sm:hidden">
        Etapa {at + 1} de {steps.length}: {steps[at][1]}
      </li>
    </ol>
  );
}
