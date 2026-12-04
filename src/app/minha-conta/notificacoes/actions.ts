"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { readPrefs, type NotifyPrefs } from "@/lib/notify-prefs";

export async function saveNotifyPrefsAction(prefs: NotifyPrefs, waOptIn: boolean) {
  const u = await getCurrentUser();
  if (!u) return { error: "Entre na sua conta." };
  const clean = readPrefs(JSON.stringify(prefs)); // só os tipos conhecidos
  await db.user.update({ where: { id: u.id }, data: { notifyJson: JSON.stringify(clean), waOptIn } });
  revalidatePath("/minha-conta/notificacoes");
  return { ok: true };
}
