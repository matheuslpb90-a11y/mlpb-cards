import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { MYP_ATTRIBUTION, mypFind, mypPrice } from "@/lib/myp";
import { TCGDEX, getJson, searchByCode, searchByName } from "@/lib/card-search";

export type { LookupCard } from "@/lib/card-search";

// Busca de cartas Pokémon para o painel (somente admin).
// Fontes, em ordem: TCGdex (português, depois inglês) e Pokémon TCG API (inglês).
// GET ?q=nome&num=025      → lista de resultados
// GET ?tcgdex=<id>&lang=en → detalhes de uma carta da TCGdex

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return NextResponse.json({ error: "Acesso negado" }, { status: 403 });

  const url = new URL(req.url);

  // Detalhes de uma carta da TCGdex
  const tcgdexId = url.searchParams.get("tcgdex");
  if (tcgdexId) {
    const lang = url.searchParams.get("lang") || "en";
    try {
      const d = await getJson(`${TCGDEX}/${lang}/cards/${encodeURIComponent(tcgdexId)}`);
      const total = d?.set?.cardCount?.official;
      return NextResponse.json({
        name: d?.name ?? "",
        setName: d?.set?.name ?? "",
        number: total ? `${d.localId}/${total}` : d?.localId ?? "",
        rarity: d?.rarity ?? "",
      });
    } catch (e) {
      return NextResponse.json({ error: String(e) }, { status: 502 });
    }
  }

  // Só o preço de mercado (MYP Cards) de uma carta: ?myp=nome&num=025/165&idioma=Português&finish=Foil
  const mypName = url.searchParams.get("myp");
  if (mypName) {
    try {
      const list = await mypFind(mypName, url.searchParams.get("num") ?? "");
      const idioma = url.searchParams.get("idioma") ?? undefined;
      const finish = url.searchParams.get("finish") ?? undefined;
      return NextResponse.json({
        attribution: MYP_ATTRIBUTION,
        results: list.slice(0, 30).map((c) => ({ ...c, price: mypPrice(c, idioma, finish) })),
        message: list.length ? undefined : "A MYP não encontrou carta com esse nome exato (use o nome em inglês ou português, ex.: Charizard ex).",
      });
    } catch (e) {
      return NextResponse.json({ results: [], message: `Não deu para consultar a MYP: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  // Busca pelo código impresso na carta: "094/083", "TG12/TG30", "SVP053"
  const codigo = (url.searchParams.get("codigo") ?? "").trim().toUpperCase();
  if (codigo) {
    const idioma = url.searchParams.get("idioma") ?? "Português";
    return NextResponse.json(await searchByCode(codigo, idioma));
  }

  const q = (url.searchParams.get("q") ?? "").trim();
  const num = (url.searchParams.get("num") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ results: [], message: "Digite pelo menos 2 letras." });

  const idioma = url.searchParams.get("idioma") ?? "Português";
  return NextResponse.json(await searchByName(q, num, idioma));
}
