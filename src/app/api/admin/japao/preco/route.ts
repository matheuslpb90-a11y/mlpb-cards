import { getCurrentUser } from "@/lib/auth";
import { getJpConfig } from "@/lib/jp/db";
import { readPriceForm } from "@/lib/jp/price-form";
import { jpPrice, jpSaving } from "@/lib/jp/pricing";

export const dynamic = "force-dynamic";

/** Prévia do preço na tela de cotação (só admin; o cálculo fica no servidor). */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") return Response.json({ error: "Acesso negado." }, { status: 403 });
  const pf = readPriceForm(new URL(req.url).searchParams);
  if (typeof pf === "string") return Response.json({ error: pf }, { headers: { "Cache-Control": "no-store" } });
  const r = jpPrice(pf, await getJpConfig());
  const finalCents = pf.overrideCents ?? r.priceCents;
  const finalProfitCents = finalCents - r.costCents;
  return Response.json(
    { r: { ...r, finalCents, saving: jpSaving(finalCents, pf.mypCents, pf.ligaCents), finalProfitCents, finalProfitPct: finalCents > 0 ? (finalProfitCents / finalCents) * 100 : 0 } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
