"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export async function saveNewsConfigAction(on: boolean, hours: number[], perPost: number) {
  await requireAdmin();
  const { saveNewsConfig } = await import("@/lib/news");
  await saveNewsConfig({ on, hours, perPost });
  await logActivity("auction_saved", `Notícias no grupo: ${on ? "ligadas" : "desligadas"}`);
  revalidatePath("/admin/noticias");
  return { ok: "Salvo ✔" };
}

/** Mostra o que seria postado agora, sem mandar nada. */
export async function previewNewsAction(perPost: number) {
  await requireAdmin();
  const { pickNews, formatNews } = await import("@/lib/news");
  const r = await pickNews(perPost);
  return {
    text: r.picked.length ? formatNews(r.picked) : "",
    candidates: r.candidates.length,
    ai: r.ai,
    error: r.error,
  };
}

export async function postNewsNowAction(perPost: number) {
  await requireAdmin();
  const { postNews } = await import("@/lib/news");
  const r = await postNews(perPost);
  revalidatePath("/admin/noticias");
  return r;
}
