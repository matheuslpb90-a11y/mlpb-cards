"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function setWaOptInAction(on: boolean) {
  const u = await getCurrentUser();
  if (!u) return { error: "Entre na sua conta." };
  await db.user.update({ where: { id: u.id }, data: { waOptIn: on } });
  revalidatePath("/minha-conta/leiloes");
  return { ok: true };
}
