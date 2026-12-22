"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { cookies } from "next/headers";
import { getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { onlyDigits } from "@/lib/money";
import { attempts, recordAttempt } from "@/lib/rate-limit";
import { clientAcceptTerms, clientAnswerQuote, clientConfirmCpf, clientCreateRequest, clientJoinList } from "@/lib/jp/client-data";

type State = { error?: string; ok?: boolean } | undefined;

const profileSchema = z.object({
  name: z.string().trim().min(3, "Informe seu nome completo").refine((n) => n.split(/\s+/).length >= 2, "Informe nome e sobrenome"),
  phone: z.string().transform(onlyDigits).pipe(z.string().min(10, "WhatsApp inválido (coloque o DDD)")),
  cpf: z.string().transform(onlyDigits).refine((s) => s.length === 11, "CPF deve ter 11 dígitos"),
  cep: z.string().transform(onlyDigits).refine((s) => s.length === 8, "CEP deve ter 8 dígitos"),
  street: z.string().trim().min(1, "Informe a rua"),
  number: z.string().trim().min(1, "Informe o número"),
  complement: z.string().trim().default(""),
  neighborhood: z.string().trim().min(1, "Informe o bairro"),
  city: z.string().trim().min(1, "Informe a cidade"),
  state: z.string().trim().length(2, "UF com 2 letras").transform((s) => s.toUpperCase()),
});

/** Cadastro do serviço: completa CPF, WhatsApp, endereço e registra os aceites (Termos + LGPD). */
export async function jpSignupAction(_: State, form: FormData): Promise<State> {
  const user = await getCurrentUser();
  if (!user) return { error: "Faça login novamente." };
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (form.get("terms") !== "on") return { error: "Para usar o serviço, aceite os Termos do serviço de encomenda." };
  if (form.get("privacy") !== "on") return { error: "Para usar o serviço, aceite a Política de Privacidade." };
  await db.user.update({ where: { id: user.id }, data: parsed.data });
  await clientAcceptTerms(user.id);
  redirect("/japao");
}

/** Foto enviada pelo cliente no pedido (reduzida no navegador). */
export async function uploadJpPhotoAction(dataUrl: string): Promise<{ url?: string; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Faça login novamente." };
  const key = `jpimg:${user.id}`;
  if ((await attempts(key, 60)) >= 30) return { error: "Muitas fotos em pouco tempo. Tente de novo mais tarde." };
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { error: "Formato de imagem inválido. Use JPG ou PNG." };
  const data = Buffer.from(m[2], "base64");
  if (data.length > 900_000) return { error: "Imagem muito grande." };
  await recordAttempt(key);
  const img = await db.image.create({ data: { mime: m[1], data } });
  return { url: `/api/imagens/${img.id}` };
}

const requestSchema = z.object({
  description: z.string().trim().min(3, "Descreva o que você procura").max(1500, "Descrição muito longa"),
  link: z
    .string()
    .trim()
    .max(600, "Link muito longo")
    .refine((s) => s === "" || /^https?:\/\/\S+$/i.test(s), "O link precisa começar com http:// ou https://")
    .default(""),
  note: z.string().trim().max(1000, "Observação muito longa").default(""),
  photos: z.string().default("[]"),
});

export async function createJpRequestAction(_: State, form: FormData): Promise<State> {
  const user = await getCurrentUser();
  if (!user) return { error: "Faça login novamente." };
  const parsed = requestSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  let photos: string[] = [];
  try {
    photos = (JSON.parse(parsed.data.photos) as unknown[]).filter((p): p is string => typeof p === "string" && /^\/api\/imagens\/[a-z0-9]+$/i.test(p)).slice(0, 3);
  } catch {
    photos = [];
  }
  const key = `jpreq:${user.id}`;
  if ((await attempts(key, 24 * 60)) >= 30) return { error: "Você fez muitos pedidos hoje. Fale com a gente no WhatsApp." };
  await recordAttempt(key);
  try {
    await clientCreateRequest(user.id, { description: parsed.data.description, link: parsed.data.link, note: parsed.data.note, photos });
  } catch {
    return { error: "Não foi possível enviar o pedido. Tente de novo em instantes." };
  }
  revalidatePath("/japao");
  return { ok: true };
}

/** Aceitar ou recusar uma cotação. Aceitar transforma a cotação em item comprado (o banco copia o preço; o cliente não vê custo). */
export async function answerQuoteAction(form: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/japao");
  const id = String(form.get("id") ?? "").slice(0, 60);
  await clientAnswerQuote(user.id, id, form.get("decision") === "accept");
  revalidatePath("/japao");
  revalidatePath("/japao/pedidos");
}

/** Troca de senha (aba Dados). Quem entra pelo Google pode criar uma senha sem informar a atual. */
export async function changePasswordAction(_: State, form: FormData): Promise<State> {
  const user = await getCurrentUser();
  if (!user) return { error: "Faça login novamente." };
  const current = String(form.get("current") ?? "");
  const next = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const key = `pwchange:${user.id}`;
  if ((await attempts(key, 15)) >= 5) return { error: "Muitas tentativas. Espere alguns minutos." };
  if (next.length < 8) return { error: "A nova senha deve ter pelo menos 8 caracteres." };
  if (next !== confirm) return { error: "A confirmação não é igual à nova senha." };
  if (!(user.googleId && !current) && !(await verifyPassword(current, user.passwordHash))) {
    await recordAttempt(key);
    return { error: "Senha atual incorreta." };
  }
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  // encerra as outras sessões abertas (outros aparelhos)
  const sid = (await cookies()).get("mlpb_session")?.value ?? "";
  await db.session.deleteMany({ where: { userId: user.id, id: { not: sid } } });
  return { ok: true };
}

// ───────── Envios ─────────
const JOIN_ERRORS: Record<string, string> = {
  lista_fechada: "A lista de envio desta semana já fechou.",
  termo: "Para envio em grupo, aceite o termo de responsabilidade.",
  codigo_invalido: "Código de convite não encontrado nesta lista.",
  recebedor_com_participantes: "Você é o recebedor de um grupo que já tem participantes: não dá para sair dele.",
};

export async function joinListAction(_: State, form: FormData): Promise<State> {
  const user = await getCurrentUser();
  if (!user) return { error: "Faça login novamente." };
  const listId = String(form.get("listId") ?? "").slice(0, 50);
  const cancel = form.get("cancel") === "1";
  const itemIds = cancel ? [] : form.getAll("items").map(String).filter((s) => /^[a-z0-9]{10,40}$/i.test(s)).slice(0, 300);
  const m = String(form.get("mode") ?? "solo");
  const mode = m === "criar" || m === "entrar" ? m : "solo";
  if (!cancel && itemIds.length === 0) return { error: "Marque pelo menos um item para enviar." };
  if (!cancel && mode === "entrar" && !String(form.get("code") ?? "").trim()) return { error: "Digite o código de convite do grupo." };
  try {
    const r = await clientJoinList(user.id, {
      listId,
      itemIds,
      mode,
      code: String(form.get("code") ?? "").slice(0, 12),
      terms: form.get("terms") === "on",
    });
    if (JOIN_ERRORS[r]) return { error: JOIN_ERRORS[r] };
  } catch {
    return { error: "Nenhum dos itens marcados pode entrar nesta lista." };
  }
  revalidatePath("/japao/envios");
  revalidatePath("/japao/pedidos");
  return { ok: true };
}

export async function confirmCpfAction(form: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  await clientConfirmCpf(user.id, String(form.get("id") ?? "").slice(0, 50));
  revalidatePath("/japao", "layout");
}
