import { NextResponse, after } from "next/server";
import { getCurrentUser, profileComplete } from "@/lib/auth";
import { attempts, recordAttempt } from "@/lib/rate-limit";
import { placeVote } from "@/lib/web-auction/core";
import { canSeeAuctions } from "@/lib/web-auction/view";

// Voto: o navegador manda só a carta e a posição (0–4). Todo o resto é decidido aqui no servidor.
export async function POST(req: Request) {
  if (!(await canSeeAuctions())) return NextResponse.json({ error: "Leilões indisponíveis." }, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta para votar." }, { status: 401 });
  if (!profileComplete(user)) return NextResponse.json({ error: "Complete seu cadastro (telefone, CPF e endereço) para votar." }, { status: 403 });
  const key = `vote:${user.id}`;
  if ((await attempts(key, 1)) >= 20) return NextResponse.json({ error: "Muitos votos em pouco tempo. Espere um minutinho." }, { status: 429 });
  await recordAttempt(key);
  const body = (await req.json().catch(() => null)) as { itemId?: unknown; priceIndex?: unknown } | null;
  const r = await placeVote(user.id, String(body?.itemId ?? ""), Number(body?.priceIndex));
  if ("error" in r) return NextResponse.json(r, { status: 409 });
  // avisos (grupo, quem foi coberto) logo depois de responder
  after(() => import("@/lib/web-auction/outbox").then((m) => m.processOutbox()).catch(() => {}));
  return NextResponse.json(r);
}
