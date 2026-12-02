import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Qual versão do site está no ar (para conferir se a última publicação na Vercel entrou).
// ?db=1 também mede quanto tempo o banco de dados leva para responder (diagnóstico de lentidão).
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const out: Record<string, unknown> = {
    versao: (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7),
    mensagem: process.env.VERCEL_GIT_COMMIT_MESSAGE?.split("\n")[0] ?? "",
    regiao: process.env.VERCEL_REGION ?? "",
  };
  if (new URL(req.url).searchParams.get("db")) {
    const ms: number[] = [];
    for (let i = 0; i < 4; i++) {
      const t = performance.now();
      await db.$queryRaw`SELECT 1`;
      ms.push(Math.round(performance.now() - t));
    }
    out.bancoMs = ms;
  }
  // ?base=1: confere se a base de cartas (TCGdex) responde a partir do servidor do site
  if (new URL(req.url).searchParams.get("base")) {
    const t = performance.now();
    try {
      const r = await fetch("https://api.tcgdex.net/v2/zh-tw/sets", { cache: "no-store", signal: AbortSignal.timeout(10000) });
      const j = (await r.json()) as { id: string; name: string; cardCount?: { official?: number } }[];
      out.tcgdex = { status: r.status, ms: Math.round(performance.now() - t), colecoesZhTw: Array.isArray(j) ? j.length : 0, com107: Array.isArray(j) ? j.filter((x) => x.cardCount?.official === 107).map((x) => `${x.id} ${x.name}`) : [] };
    } catch (e) {
      out.tcgdex = { erro: String((e as { cause?: unknown })?.cause ?? e).slice(0, 200) };
    }
  }
  return NextResponse.json(out);
}
