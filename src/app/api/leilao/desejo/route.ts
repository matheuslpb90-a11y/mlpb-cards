import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

// Lista de desejos: liga/desliga o aviso "esta carta acaba em 10 minutos".
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta." }, { status: 401 });
  const { itemId } = ((await req.json().catch(() => ({}))) ?? {}) as { itemId?: string };
  if (!itemId || !(await db.webAuctionItem.findUnique({ where: { id: itemId }, select: { id: true } }))) return NextResponse.json({ error: "Carta não encontrada." }, { status: 404 });
  const k = { userId_itemId: { userId: user.id, itemId } };
  const exists = await db.webAuctionWatch.findUnique({ where: k });
  if (exists) await db.webAuctionWatch.delete({ where: k });
  else await db.webAuctionWatch.create({ data: { userId: user.id, itemId } });
  return NextResponse.json({ watched: !exists });
}
