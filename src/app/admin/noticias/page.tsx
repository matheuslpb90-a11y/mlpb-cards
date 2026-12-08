import { db } from "@/lib/db";
import { getNewsConfig, newsAiEnabled } from "@/lib/news";
import { fmtDate } from "@/lib/auctions";
import { NewsPanel } from "./NewsPanel";

export const dynamic = "force-dynamic";

export default async function NewsPage() {
  const config = await getNewsConfig();
  const ai = newsAiEnabled();
  const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
  const posted = await db.newsItem.findMany({ where: { postedAt: { not: null } }, orderBy: { postedAt: "desc" }, take: 30 });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">📰 Notícias de Pokémon TCG no grupo</h1>
      <div className="card space-y-2 p-4 text-sm">
        <p>O bot procura as notícias mais recentes de Pokémon TCG (Brasil e mundo) e posta um resumo no grupo nos horários que você escolher — sem marcar ninguém.</p>
        {!group && <p className="text-amber-300">⚠️ Configure primeiro o grupo em Painel → Bot WhatsApp.</p>}
        {ai ? (
          <p className="text-green-300">✔ Tradução ligada: notícias de fora chegam traduzidas para o português, e as repetidas são juntadas.</p>
        ) : (
          <p className="text-amber-300">
            ⚠️ Sem tradução ainda: por enquanto só posto as notícias brasileiras. Para incluir as do mundo traduzidas, crie uma chave em console.anthropic.com
            (API Keys) e cadastre na Vercel como <code>ANTHROPIC_API_KEY</code>, depois Redeploy. Não me mande a chave.
          </p>
        )}
      </div>
      <NewsPanel config={config} />
      <section className="card p-4 text-sm">
        <h2 className="mb-2 font-bold">Últimas postadas</h2>
        {posted.length === 0 ? (
          <p className="text-slate-500">Nenhuma ainda.</p>
        ) : (
          <ul className="space-y-1">
            {posted.map((n) => (
              <li key={n.id}>
                {n.lang === "pt" ? "🇧🇷" : "🌎"} {n.titlePt || n.title} <span className="text-slate-500">· {n.source} · {n.postedAt ? fmtDate(n.postedAt) : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
