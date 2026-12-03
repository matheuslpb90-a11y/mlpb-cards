import { NextResponse, after } from "next/server";
import { db } from "@/lib/db";
import { getLmHookConfig, keyMatches } from "@/lib/leilomania-webhook";
import { log } from "@/lib/zapi";

// Recebe os avisos da Leilomania (House of Cards) e repassa a mensagem pronta para o grupo do WhatsApp.
// Responde 200 na hora (eles desistem em ~3 s) e envia para o grupo logo depois.
export async function POST(req: Request) {
  const cfg = await getLmHookConfig();
  if (!keyMatches(cfg.key, req.headers.get("x-api-key") ?? "")) return NextResponse.json({ error: "chave inválida" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { type?: string; message?: string; shouldTagEveryone?: boolean } | null;
  const type = String(body?.type ?? "");
  const message = String(body?.message ?? "").trim().slice(0, 2000);
  // lembretes antes de começar: o próprio bot manda (15, 10 e 5 min), então os da Leilomania são ignorados
  if (!message || type === "reminder" || !cfg.types.includes(type)) return NextResponse.json({ ok: true, ignored: true });

  after(async () => {
    try {
      await db.setting.upsert({ where: { key: "lmWebhookLastAt" }, create: { key: "lmWebhookLastAt", value: new Date().toISOString() }, update: { value: new Date().toISOString() } });
      const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
      if (!group) return;
      const { whapiEnabled, whapiTextEx } = await import("@/lib/whapi");
      // marca todos só no INÍCIO do leilão (o fim é avisado pelo próprio bot, 15 min antes de acabar)
      if (type === "starting" && cfg.tagEveryone && whapiEnabled()) {
        // marca todos sem mostrar os @ (igual ao !all)
        const { groupInfo } = await import("@/lib/moderation");
        const { WHATSAPP_NUMBER } = await import("@/lib/whatsapp");
        const { phoneKey } = await import("@/lib/phone");
        const info = await groupInfo(group).catch(() => null);
        const people = info ? info.participants.map((p) => p.phone).filter((p) => phoneKey(p) !== phoneKey(WHATSAPP_NUMBER)) : [];
        await whapiTextEx(group, message, { mentions: people });
      } else {
        const { sendText } = await import("@/lib/zapi");
        await sendText(group, message);
      }
      await log("leilomania-webhook", { type });
    } catch (e) {
      await log("erro-leilomania-webhook", { type, error: String(e) });
    }
  });
  return NextResponse.json({ ok: true });
}
