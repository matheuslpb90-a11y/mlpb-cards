"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { fixSetNames } from "@/lib/set-audit";
import { logActivity } from "@/lib/activity";

export async function fixSetNamesAction(fixes: { id: string; setName: string }[]) {
  await requireAdmin();
  const r = await fixSetNames(fixes.slice(0, 500));
  await logActivity("cards_bulk", `Revisão de coleções: ${r.moved} carta(s) corrigida(s), ${r.merged} duplicada(s) juntada(s)`);
  revalidatePath("/admin/colecao/revisar");
  revalidatePath("/catalogo");
  revalidatePath("/admin/cartas");
  return { ok: `✔ ${r.moved} carta(s) com a coleção corrigida e ${r.merged} cadastro(s) duplicado(s) juntado(s) (estoque somado).` };
}
