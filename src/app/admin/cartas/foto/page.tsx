import Link from "next/link";
import { scanEnabled } from "@/lib/card-scan";
import { PhotoBatch } from "./PhotoBatch";

export const dynamic = "force-dynamic";
// a leitura da foto pela IA pode levar até ~1 minuto
export const maxDuration = 300;

export default function PhotoBatchPage() {
  return (
    <div className="space-y-4">
      <Link href="/admin/cartas" className="text-sm text-slate-500 hover:underline">← Cartas</Link>
      <h1 className="text-2xl font-bold">📸 Cadastrar cartas por foto (lote)</h1>
      <p className="text-sm text-slate-600">
        Coloque várias cartas lado a lado (ou uma página de fichário), com a frente para cima e o <strong>número do rodapé visível</strong>, e tire uma foto.
        Pode mandar várias fotos de uma vez. O site reconhece cada carta, acha a imagem oficial e o preço de mercado, e mostra tudo para você conferir antes de cadastrar.
      </p>
      {scanEnabled() ? (
        <PhotoBatch />
      ) : (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          ⚠️ Para ler as fotos, o site precisa da chave da IA (<code>ANTHROPIC_API_KEY</code>) no Vercel — a mesma usada nas notícias.
        </p>
      )}
    </div>
  );
}
