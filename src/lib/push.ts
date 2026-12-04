import "server-only";
import webpush from "web-push";
import { db } from "./db";

// Notificações push (Web Push / VAPID). As chaves são geradas uma vez e guardadas no banco (nunca no código).
async function vapid() {
  const row = await db.setting.findUnique({ where: { key: "vapidKeys" } });
  if (row) return JSON.parse(row.value) as { publicKey: string; privateKey: string };
  const keys = webpush.generateVAPIDKeys();
  // se duas requisições gerarem ao mesmo tempo, fica a primeira que gravou
  await db.setting.create({ data: { key: "vapidKeys", value: JSON.stringify(keys) } }).catch(() => {});
  const saved = await db.setting.findUnique({ where: { key: "vapidKeys" } });
  return JSON.parse(saved!.value) as { publicKey: string; privateKey: string };
}

export async function vapidPublicKey() {
  return (await vapid()).publicKey;
}

export type PushMsg = { title: string; body: string; url?: string; tag?: string };

/** Manda a notificação para todos os aparelhos da pessoa. Inscrições que não existem mais são apagadas. */
export async function sendPush(userId: string, msg: PushMsg) {
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  if (!subs.length) return 0;
  const k = await vapid();
  webpush.setVapidDetails("https://www.mlpbcards.com.br", k.publicKey, k.privateKey);
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 3600, urgency: "high" });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      }
    }),
  );
  return sent;
}
