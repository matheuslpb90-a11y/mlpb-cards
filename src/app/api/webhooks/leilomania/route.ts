import { NextResponse, after } from "next/server";
import { db } from "@/lib/db";
import { getLmHookConfig, keyMatches, recordLmHook } from "@/lib/leilomania-webhook";
import { log } from "@/lib/zapi";

export const maxDuration = 60;

// Recebe os avisos da Leilomania (House of Cards) e repassa a mensagem pronta para o grupo do WhatsApp.
// Responde 200 na hora (eles desistem em ~3 s) e envia para o grupo logo depois, tentando de novo se falhar.
export async function POST(req: Request) {
  const cfg = await getLmHookConfig();
  if (!keyMatches(cfg.key, req.headers.get("x-api-key") ?? "")) {
    console.log("[leilomania-webhook] chave inválida");
    return NextResponse.json({ error: "chave inválida" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { type?: string; message?: string; shouldTagEveryone?: boolean } | null;
  const type = String(body?.type ?? "");
  const message = String(body?.message ?? "").trim().slice(0, 2000);
  // lembretes antes de começar: o próprio bot manda (15, 10 e 5 min), então os da Leilomania são ignorados
  const ignored = !message ? "sem mensagem" : type === "reminder" ? "lembrete (o bot já avisa)" : !cfg.types.includes(type) ? "tipo desligado no painel" : "";
  if (ignored) {
    console.log(`[leilomania-webhook] type=${type} ignorado: ${ignored}`);
    after(() => recordLmHook({ type, status: "ignorado", detail: ignored }).catch(() => {}));
    return NextResponse.json({ ok: true, ignored: true });
  }

  after(async () => {
    const group = (await db.setting.findUnique({ where: { key: "botGroupId" } }))?.value;
    if (!group) {
      console.log(`[leilomania-webhook] type=${type} sem grupo configurado`);
      await recordLmHook({ type, status: "erro", detail: "grupo do bot não configurado" }).catch(() => {});
      return;
    }
    const { whapiEnabled, whapiTextEx } = await import("@/lib/whapi");
    const send = async () => {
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
    };
    let lastErr = "";
    for (const wait of [0, 3000, 10000]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      try {
        await send();
        console.log(`[leilomania-webhook] type=${type} enviado ao grupo`);
        await recordLmHook({ type, status: "enviado", detail: message.slice(0, 80) }).catch(() => {});
        await log("leilomania-webhook", { type });
        return;
      } catch (e) {
        lastErr = String(e).slice(0, 300);
        console.log(`[leilomania-webhook] type=${type} falha ao enviar: ${lastErr}`);
      }
    }
    await recordLmHook({ type, status: "erro", detail: lastErr }).catch(() => {});
    await log("erro-leilomania-webhook", { type, error: lastErr });
  });
  return NextResponse.json({ ok: true });
}
