import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { sendPush, vapidPublicKey } from "@/lib/push";

export const dynamic = "force-dynamic";

// GET → chave pública (para o aparelho se inscrever) e se este usuário já tem notificações ligadas
export async function GET() {
  const user = await getCurrentUser();
  const count = user ? await db.pushSubscription.count({ where: { userId: user.id } }) : 0;
  return NextResponse.json({ publicKey: await vapidPublicKey(), subscribed: count > 0 });
}

// POST { subscription } → liga neste aparelho (e manda uma notificação de teste) · DELETE { endpoint } → desliga
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta." }, { status: 401 });
  const { subscription } = ((await req.json().catch(() => ({}))) ?? {}) as { subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } };
  const endpoint = String(subscription?.endpoint ?? "");
  if (!/^https:\/\//.test(endpoint) || !subscription?.keys?.p256dh || !subscription.keys.auth) return NextResponse.json({ error: "Inscrição inválida." }, { status: 400 });
  const data = { userId: user.id, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, userAgent: (req.headers.get("user-agent") ?? "").slice(0, 200) };
  await db.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
  await sendPush(user.id, { title: "🔔 Notificações ligadas!", body: "Você vai saber na hora quando cobrirem seu lance ou quando vencer uma carta.", url: "/minha-conta/leiloes", tag: "boas-vindas" }).catch(() => {});
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta." }, { status: 401 });
  const { endpoint } = ((await req.json().catch(() => ({}))) ?? {}) as { endpoint?: string };
  await db.pushSubscription.deleteMany({ where: { userId: user.id, ...(endpoint ? { endpoint } : {}) } });
  return NextResponse.json({ ok: true });
}
