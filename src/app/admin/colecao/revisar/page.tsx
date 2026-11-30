import Link from "next/link";
import { auditSetNames } from "@/lib/set-audit";
import { Review } from "./Review";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Revisar coleções — Painel" };

export default async function RevisarColecoes() {
  let rows: Awaited<ReturnType<typeof auditSetNames>> = [];
  let error = "";
  try {
    rows = await auditSetNames();
  } catch (e) {
    error = String(e);
  }
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin/colecao" className="text-sm text-slate-400">← Cadastrar coleção</Link>
        <h1 className="text-2xl font-bold">🔎 Revisar coleções</h1>
        <p className="text-sm text-slate-500">
          Cartas cuja coleção não bate com o número (ex.: <b>129/159</b> cadastrada numa coleção de 217 cartas). O site sugere a coleção certa pelo número e pelo nome.
          As com ✓ são certeiras; as com ⚠️ confira antes. Ao corrigir, se a mesma versão da carta já existir na coleção certa, o estoque é <b>somado</b> e o cadastro duplicado sai — nada fica a mais.
        </p>
      </div>
      {error ? <p className="rounded bg-red-950/60 p-3 text-sm text-red-300">Não consegui consultar a base de coleções agora ({error}). Tente de novo em instantes.</p> : <Review rows={rows} />}
    </div>
  );
}
