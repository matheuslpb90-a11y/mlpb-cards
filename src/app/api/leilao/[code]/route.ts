import { NextResponse } from "next/server";
import { canSeeAuctions, liveAuction } from "@/lib/web-auction/view";

export const dynamic = "force-dynamic";

// Dados ao vivo do leilão (a tela consulta a cada poucos segundos).
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!(await canSeeAuctions())) return NextResponse.json({ error: "indisponível" }, { status: 404 });
  const data = await liveAuction(Number((await params).code) || -1);
  if (!data) return NextResponse.json({ error: "Leilão não encontrado" }, { status: 404 });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
