"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { walletAdd } from "@/lib/wallet";

export async function walletAdjustAction(input: { phone: string; name: string; kind: "CREDITO" | "FRETE"; amount: string; reason: string }) {
  const admin = await requireAdmin();
  const phone = input.phone.replace(/\D/g, "");
  if (phone.length < 10) return { error: "WhatsApp inválido (DDD + número)." };
  const n = Number(input.amount.replace(/\./g, "").replace(",", "."));
  if (!n) return { error: "Informe o valor (use − para tirar)." };
  const amount = input.kind === "CREDITO" ? Math.round(n * 100) : Math.round(n);
  const r = await walletAdd({ phone, name: input.name, kind: input.kind, amount, reason: input.reason || (amount > 0 ? "Crédito da loja" : "Ajuste") });
  if (!r.ok) return { error: r.reason === "saldo insuficiente" ? "O cliente não tem saldo suficiente para tirar esse valor." : r.reason };
  await logActivity("points_launch", `Carteira: ${input.kind === "CREDITO" ? `R$ ${n}` : `${n} frete(s)`} para ${phone} por ${admin.name}`);
  revalidatePath("/admin/carteira");
  return { ok: "✔ Lançado na carteira." };
}
