import { getCurrentUser } from "@/lib/auth";
import { clientItems, clientShipping } from "@/lib/jp/client-data";
import { clientFreightSheet, clientSheet, periodFromParams } from "@/lib/jp/report";
import { buildCsv, buildXlsx } from "@/lib/jp/xlsx";

export const dynamic = "force-dynamic";

/** Relatório do cliente: só a view pública (os próprios itens, sem custo nem referências). */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Faça login.", { status: 401 });
  const url = new URL(req.url);
  const { from, to } = periodFromParams(url.searchParams.get("de"), url.searchParams.get("ate"));
  const items = (await clientItems(user.id, { from, to })).reverse();
  const ship = await clientShipping(user.id);
  const inPeriod = ship.packages.filter((p) => (!from || p.createdAt >= from) && (!to || p.createdAt <= to));
  const sheet = clientSheet(items, ship.packages);
  const freight = clientFreightSheet(inPeriod, ship.charges);
  const name = `mlpb-japao-${new Date().toISOString().slice(0, 10)}`;
  if (url.searchParams.get("formato") === "csv" || url.searchParams.get("tabela") === "fretes")
    return new Response(buildCsv(url.searchParams.get("tabela") === "fretes" ? freight : sheet), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}${url.searchParams.get("tabela") === "fretes" ? "-envios" : ""}.csv"`, "Cache-Control": "no-store" } });
  return new Response(Buffer.from(buildXlsx([sheet, freight])), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"`, "Cache-Control": "no-store" },
  });
}
