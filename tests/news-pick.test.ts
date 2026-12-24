import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Falha do Claude não pode virar "nada relevante": as manchetes seriam marcadas como vistas e perdidas.
const m = vi.hoisted(() => ({ parse: vi.fn(), create: vi.fn(async (_: { data: { lang: string } }) => ({})), sendText: vi.fn(async () => {}) }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { beta = { messages: { parse: m.parse } }; } }));
vi.mock("@/lib/db", () => ({
  db: { newsItem: { findMany: async () => [], create: m.create, updateMany: async () => ({}) }, setting: { findUnique: async () => ({ value: "grupo" }) } },
}));
vi.mock("@/lib/zapi", () => ({ log: async () => {}, sendText: m.sendText }));
import { pickNews, postNews } from "@/lib/news";

const rss = (title: string) => `<rss><item><title>${title}</title><link>https://a.b/x</link><source url="https://a.b">Site</source></item></rss>`;

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  vi.stubGlobal("fetch", async (url: string) => new Response(rss(url.includes("hl=pt-BR") ? "Nova coleção no Brasil" : "New set revealed")));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("escolha das notícias com o Claude", () => {
  it.each(["refusal", "max_tokens"])("sem resposta válida (%s): posta as brasileiras e guarda as de fora", async (stop_reason) => {
    m.parse.mockResolvedValue({ stop_reason, parsed_output: null });
    const r = await postNews(3);
    expect(r.posted).toBe(1);
    expect(r.error).toContain(stop_reason);
    expect(m.create.mock.calls.map(([a]) => a.data.lang)).toEqual(["pt"]);
  });

  it("lista vazia de verdade continua sendo 'nada relevante'", async () => {
    m.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: { noticias: [] } });
    const r = await pickNews(3);
    expect(r).toMatchObject({ picked: [], ai: true });
    expect((await postNews(3)).posted).toBe(0);
    expect(m.create).toHaveBeenCalledTimes(2);
  });
});
