"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { saveCustomer, type CustomerData } from "@/lib/customers";
import { logActivity } from "@/lib/activity";

export async function saveCustomerAction(phone: string, data: CustomerData): Promise<{ ok?: boolean; error?: string }> {
  await requireAdmin();
  if (!data.name?.trim()) return { error: "Informe pelo menos o nome." };
  const cpf = (data.cpf ?? "").replace(/\D/g, "");
  if (cpf && cpf.length !== 11) return { error: "CPF deve ter 11 números (ou deixe em branco)." };
  const wa = (data.whatsapp ?? "").replace(/\D/g, "");
  if (wa && !(wa.length >= 10 && wa.length <= 13)) return { error: "WhatsApp inválido. Use DDD + número, ex.: 11 94071-5147." };
  const cep = (data.cep ?? "").replace(/\D/g, "");
  if (cep && cep.length !== 8) return { error: "CEP deve ter 8 números (ou deixe em branco)." };
  await saveCustomer(phone, data);
  await logActivity("customer_saved", `Cadastro de ${data.name.trim()} (+${phone})`);
  revalidatePath("/admin/faturas");
  return { ok: true };
}
