import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/zapi", () => ({ log: async () => {}, sendText: async () => {} }));
import { formatNews, newsKey, parseRss } from "@/lib/news";

const XML = `<rss><channel><item><title>Pokémon TCG reveals new set &amp; promo - ScreenRant</title><link>https://news.google.com/rss/articles/abc</link><pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate><source url="https://screenrant.com">ScreenRant</source></item>
<item><title><![CDATA[Nova coleção de Pokémon Estampas Ilustradas chega ao Brasil - Jovem Nerd]]></title><link>https://news.google.com/rss/articles/def</link><pubDate>bad</pubDate><source url="https://jovemnerd.com.br">Jovem Nerd</source></item></channel></rss>`;

describe("notícias", () => {
  it("lê o RSS do Google News", () => {
    const r = parseRss(XML, "en");
    expect(r).toHaveLength(2);
    expect(r[0].title).toBe("Pokémon TCG reveals new set & promo");
    expect(r[0].source).toBe("ScreenRant");
    expect(r[0].publishedAt?.toISOString()).toBe("2026-12-08T12:00:00.000Z");
    expect(r[1].title).toBe("Nova coleção de Pokémon Estampas Ilustradas chega ao Brasil");
    expect(r[1].publishedAt).toBeNull();
  });
  it("mesma manchete gera a mesma chave", () => {
    expect(newsKey("Pokémon TCG: Nova Coleção!")).toBe(newsKey("pokemon tcg nova colecao - Site X"));
  });
  it("formata a mensagem", () => {
    const t = formatNews([{ key: "k", title: "x", source: "ScreenRant", url: "https://a.b", lang: "en", publishedAt: null, titlePt: "Nova coleção revelada", summary: "Resumo." }]);
    expect(t).toContain("🌎 *Nova coleção revelada* _(ScreenRant, traduzido)_\nResumo.\n🔗 https://a.b");
  });
});
