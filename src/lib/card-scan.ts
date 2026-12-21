import "server-only";
import { FINISHES, LANGUAGES } from "./catalog";

// Reconhece as cartas de uma foto de lote (várias cartas lado a lado, página de fichário…) com o Claude.
// Só identifica o que está impresso; o casamento com a base de cartas e o preço vêm depois (card-search / MYP).

export type ScannedCard = {
  name: string; // nome como impresso na carta
  nameEn: string; // nome em inglês, se souber (ajuda a achar na base)
  number: string; // número impresso, ex.: "199/165", "TG12/TG30", "SVP 053"
  setName: string; // coleção, se reconhecer
  language: string; // um dos LANGUAGES
  finish: string; // um dos FINISHES
  readable: boolean; // número/nome legível na foto
  note: string; // observação curta (ex.: "número cortado", "carta virada")
};

export function scanEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const SYSTEM = `Você cataloga cartas de Pokémon TCG para o estoque de uma loja brasileira, a partir de UMA foto com VÁRIAS cartas (lote na mesa, página de fichário, cartas em sleeves ou toploaders).

Liste TODAS as cartas visíveis com a frente para cima, na ordem de leitura: de cima para baixo, da esquerda para a direita. Não liste cartas viradas de costas nem objetos que não são cartas.

Para cada carta:
- "nome": o nome exatamente como impresso (ex.: "Charizard ex", "Pikachu", "Treinadora Pesquisa de Professores"). Para Treinador/Energia, o nome do card.
- "nome_ingles": o nome em inglês, se você souber com segurança (ex.: "Professor's Research"); senão repita o nome.
- "numero": o número de coleção impresso no rodapé (canto inferior esquerdo ou direito), exatamente como aparece: "199/165", "025/198", "TG12/TG30", "GG05/GG70", "SVP 053", "SWSH020". Leia com cuidado cada dígito. Se não der para ler, deixe vazio.
- "colecao": o nome da coleção se você reconhecer com segurança pelo símbolo/número (ex.: "Escarlate e Violeta 151"); senão vazio.
- "idioma": "Português", "Inglês", "Japonês" ou "Chinês", pelo texto da carta.
- "acabamento": "Normal" (sem brilho), "Foil" (a arte brilha — holo, ex, V, ilustração especial, full art), "Reverse Foil" (o brilho está na carta toda MENOS na arte), "Pokéball" ou "Master Ball" (reverse com padrão de Pokébola / Master Ball, coleções recentes), "Promo" (carta promocional com selo PROMO). Na dúvida entre Normal e Foil, use o que parecer mais provável pela raridade.
- "legivel": true se o nome E o número estão nítidos na foto; false se você teve que adivinhar algo.
- "observacao": bem curta, só se houver algo útil (ex.: "número parcialmente coberto", "reflexo na arte"). Senão vazio.

Não invente cartas. Se a mesma carta aparece 2 vezes, liste 2 vezes.`;

export async function scanCardsPhoto(base64: string, mime: "image/jpeg" | "image/png" | "image/webp"): Promise<ScannedCard[]> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const z = await import("zod/v4");
  const Schema = z.object({
    cartas: z.array(
      z.object({
        nome: z.string(),
        nome_ingles: z.string(),
        numero: z.string(),
        colecao: z.string(),
        idioma: z.enum(["Português", "Inglês", "Japonês", "Chinês"]),
        acabamento: z.enum(["Normal", "Foil", "Reverse Foil", "Pokéball", "Master Ball", "Promo"]),
        legivel: z.boolean(),
        observacao: z.string(),
      }),
    ),
  });
  const client = new Anthropic();
  const res = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(Schema) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mime, data: base64 } },
          { type: "text", text: "Liste todas as cartas desta foto." },
        ],
      },
    ],
  });
  if (res.stop_reason === "refusal") throw new Error("A IA não conseguiu analisar esta foto.");
  if (!res.parsed_output) throw new Error("A IA não devolveu a lista de cartas. Tente de novo.");
  const langs = LANGUAGES.map((l) => l.value as string);
  return res.parsed_output.cartas
    .filter((c) => c.nome.trim())
    .slice(0, 120)
    .map((c) => ({
      name: c.nome.trim(),
      nameEn: c.nome_ingles.trim() || c.nome.trim(),
      number: c.numero.trim().replace(/\s+/g, " "),
      setName: c.colecao.trim(),
      language: langs.includes(c.idioma) ? c.idioma : "Português",
      finish: (FINISHES as readonly string[]).includes(c.acabamento) ? c.acabamento : "Normal",
      readable: c.legivel,
      note: c.observacao.trim(),
    }));
}
