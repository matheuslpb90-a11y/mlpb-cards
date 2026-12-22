import { getCurrentUser } from "@/lib/auth";
import { jpAdminReport } from "@/lib/jp/admin-report";
import { periodFromParams } from "@/lib/jp/report";
import { buildCsv, buildXlsx } from "@/lib/jp/xlsx";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") return new Response("Acesso negado.", { status: 403 });
  const url = new URL(req.url);
  const { from, to } = periodFromParams(url.searchParams.get("de"), url.searchParams.get("ate"));
  const r = await jpAdminReport(from, to);
  const stamp = new Date().toISOString().slice(0, 10);
  if (url.searchParams.get("formato") === "csv") {
    const t = url.searchParams.get("tabela") as keyof typeof r.sheets;
    const sheet = r.sheets[t] ?? r.sheets.itens;
    return new Response(buildCsv(sheet), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="mlpb-japao-${t in r.sheets ? t : "itens"}-${stamp}.csv"`, "Cache-Control": "no-store" } });
  }
  const { resumo, meses, clientes, itens, fretes } = r.sheets;
  return new Response(Buffer.from(buildXlsx([resumo, meses, clientes, itens, fretes])), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="mlpb-japao-admin-${stamp}.xlsx"`, "Cache-Control": "no-store" },
  });
}
