"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/activity";
import { parseBRLToCents } from "@/lib/money";
import { asAdmin, getJpConfig, saveJpConfig } from "@/lib/jp/db";
import { JP_CONDITIONS, JP_ITEM_MANUAL, parseDecimal } from "@/lib/jp/format";
import { onlyDigits } from "@/lib/money";
import { jpPrice, splitByWeight } from "@/lib/jp/pricing";
import { readPriceForm } from "@/lib/jp/price-form";

type State = { error?: string; ok?: boolean } | undefined;

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const int = (f: FormData, k: string) => {
  const n = Math.round(parseDecimal(String(f.get(k) ?? "")) ?? NaN);
  return Number.isFinite(n) ? n : null;
};
const cond = (v: string) => ((JP_CONDITIONS as readonly string[]).includes(v) ? v : "NM");
const safeUrl = (v: string) => (v === "" || /^https?:\/\/\S+$/i.test(v) || /^\/api\/imagens\/[a-z0-9]+$/i.test(v) ? v : "");

function revalidateAll() {
  for (const p of ["/admin/japao", "/admin/japao/cotacoes", "/admin/japao/itens", "/admin/japao/pacotes", "/admin/japao/clientes", "/japao", "/japao/pedidos", "/japao/envios"]) revalidatePath(p);
}

// ───────── Configurações ─────────
export async function saveJpConfigAction(_: State, form: FormData): Promise<State> {
  const rate = parseDecimal(str(form, "rate"));
  const buyerPct = parseDecimal(str(form, "buyerPct"));
  const marketPct = parseDecimal(str(form, "marketPct"));
  const minMarginPct = parseDecimal(str(form, "minMarginPct"));
  const costPerGram = parseDecimal(str(form, "costPerGram"));
  if (!rate || rate <= 0 || rate > 10) return { error: "Câmbio inválido (ex.: 0,0370 = R$ por ¥1)." };
  if (buyerPct == null || buyerPct > 100) return { error: "Taxa da compradora deve ficar entre 0 e 100%." };
  if (!marketPct || marketPct > 300) return { error: "Percentual MLPB inválido." };
  if (minMarginPct == null || minMarginPct > 500) return { error: "Margem mínima inválida." };
  if (costPerGram == null || costPerGram > 100) return { error: "Frete estimado por grama inválido." };
  await saveJpConfig({ rate, buyerPct, marketPct, minMarginPct, costPerGram, pixKey: str(form, "pixKey", 200) });
  await logActivity("jp", `Configurações: câmbio ${rate}, compradora ${buyerPct}%, MLPB ${marketPct}% da referência, margem mín. ${minMarginPct}%, ${costPerGram}/g`);
  revalidateAll();
  return { ok: true };
}

// ───────── Preço (só servidor) ─────────
async function priceData(form: FormData) {
  const pf = readPriceForm(form);
  if (typeof pf === "string") return pf;
  const cfg = await getJpConfig();
  const r = jpPrice(pf, cfg);
  if (!pf.overrideCents && r.priceCents <= 0) return "Sem preço: informe os ienes ou uma referência de mercado.";
  return {
    yen: pf.yen,
    weightG: pf.weightG,
    mypCents: pf.mypCents,
    ligaCents: pf.ligaCents,
    mypLink: safeUrl(str(form, "mypLink", 600)),
    ligaLink: safeUrl(str(form, "ligaLink", 600)),
    jpLink: safeUrl(str(form, "jpLink", 600)),
    rate: cfg.rate,
    buyerPct: cfg.buyerPct,
    marketPct: cfg.marketPct,
    minMarginPct: cfg.minMarginPct,
    costPerGram: cfg.costPerGram,
    costCents: r.costCents,
    marketCents: r.marketCents,
    minCents: r.minCents,
    floorUsed: pf.overrideCents == null && r.floorUsed,
    priceCents: pf.overrideCents ?? r.priceCents,
    priceOverride: pf.overrideCents != null,
  };
}

// ───────── Cotações ─────────
export async function quoteRequestAction(_: State, form: FormData): Promise<State> {
  const id = str(form, "id", 50);
  const title = str(form, "title", 200);
  if (!title) return { error: "Informe o nome do item." };
  const pd = await priceData(form);
  if (typeof pd === "string") return { error: pd };
  const res = await asAdmin(async (tx) => {
    const r = await tx.jpRequest.findUnique({ where: { id } });
    if (!r) return "Pedido não encontrado.";
    if (r.status !== "AGUARDANDO" && r.status !== "COTADO") return "Esse pedido já foi respondido pelo cliente.";
    await tx.jpRequest.update({
      where: { id },
      data: {
        ...pd,
        status: "COTADO",
        title,
        condition: cond(str(form, "condition")),
        quantity: Math.max(1, int(form, "quantity") ?? 1),
        photo: safeUrl(str(form, "photo", 600)),
        quoteNote: str(form, "quoteNote", 1000),
        quotedAt: new Date(),
      },
    });
    return null;
  });
  if (res) return { error: res };
  await logActivity("jp", `Cotou "${title}" por R$ ${(pd.priceCents / 100).toFixed(2)}${pd.floorUsed ? " (trava de preço mínimo)" : ""}${pd.priceOverride ? " (preço manual)" : ""}`);
  revalidateAll();
  return { ok: true };
}

export async function deleteRequestAction(form: FormData) {
  const id = str(form, "id", 50);
  await asAdmin((tx) => tx.jpRequest.deleteMany({ where: { id, status: { in: ["AGUARDANDO", "COTADO", "RECUSADO"] } } }));
  revalidateAll();
}

// ───────── Compra manual ─────────
export async function manualPurchaseAction(_: State, form: FormData): Promise<State> {
  const userId = str(form, "userId", 50);
  const name = str(form, "name", 200);
  if (!userId) return { error: "Escolha o cliente." };
  if (!name) return { error: "Informe o nome do item." };
  const pd = await priceData(form);
  if (typeof pd === "string") return { error: pd };
  const paid = form.get("paid") === "on";
  const err = await asAdmin(async (tx) => {
    if (!(await tx.jpProfile.findUnique({ where: { userId } }))) return "Esse cliente ainda não fez o cadastro do MLPB Japão.";
    await tx.jpItem.create({
      data: {
        ...pd,
        userId,
        name,
        photo: safeUrl(str(form, "photo", 600)),
        condition: cond(str(form, "condition")),
        quantity: Math.max(1, int(form, "quantity") ?? 1),
        paidAt: paid ? new Date() : null,
        // só vai para "Chegou no fornecedor" com o pagamento confirmado
        status: str(form, "status") === "ARMAZEM" ? (paid ? "ARMAZEM" : "A_CAMINHO") : str(form, "status") === "A_CAMINHO" ? "A_CAMINHO" : "COMPRADO",
        note: str(form, "note", 1000),
      },
    });
    return null;
  });
  if (err) return { error: err };
  await logActivity("jp", `Compra manual: ${name} por R$ ${(pd.priceCents / 100).toFixed(2)}${pd.floorUsed ? " (trava de preço mínimo)" : ""}`);
  revalidateAll();
  return { ok: true };
}

// ───────── Itens ─────────
const MANUAL = JP_ITEM_MANUAL as readonly string[];

export async function bulkItemsAction(form: FormData) {
  const ids = form.getAll("ids").map(String).filter(Boolean).slice(0, 500);
  const op = str(form, "op", 40);
  if (ids.length === 0 || !op) return;
  const now = new Date();
  // itens já na lista de envio ou em pacote seguem a lista/o pacote, não mudam por aqui
  const where = { id: { in: ids }, packageId: null, status: { in: [...MANUAL] } };
  await asAdmin(async (tx) => {
    if (op.startsWith("status:")) {
      const s = op.slice(7);
      if (!MANUAL.includes(s)) return;
      // "Chegou no fornecedor" só com pagamento confirmado
      await tx.jpItem.updateMany({ where: s === "ARMAZEM" ? { ...where, paidAt: { not: null } } : where, data: { status: s } });
    } else if (op === "paid") await tx.jpItem.updateMany({ where: { id: { in: ids }, paidAt: null }, data: { paidAt: now } });
    else if (op === "unpaid") await tx.jpItem.updateMany({ where: { ...where, status: { in: ["COMPRADO", "A_CAMINHO"] } }, data: { paidAt: null } });
    else if (op === "delete") await tx.jpItem.deleteMany({ where: { ...where, paidAt: null } });
  });
  await logActivity("jp", `Itens em lote (${op}): ${ids.length}`);
  revalidateAll();
}

export async function updateItemAction(_: State, form: FormData): Promise<State> {
  const id = str(form, "id", 50);
  const name = str(form, "name", 200);
  if (!name) return { error: "Informe o nome." };
  const price = parseBRLToCents(str(form, "price"));
  const myp = str(form, "myp") ? parseBRLToCents(str(form, "myp")) : 0;
  const liga = str(form, "liga") ? parseBRLToCents(str(form, "liga")) : 0;
  if (price == null || price <= 0 || myp == null || liga == null) return { error: "Valor inválido." };
  const err = await asAdmin(async (tx) => {
    const before = await tx.jpItem.findUnique({ where: { id } });
    if (!before) return "Item não encontrado.";
    const pkg = before.packageId ? await tx.jpPackage.findUnique({ where: { id: before.packageId } }) : null;
    const weightG = Math.max(0, int(form, "weightG") ?? 0);
    if (pkg && pkg.status !== "ABERTO" && weightG !== before.weightG) return "O frete desse pacote já foi cobrado: o peso não muda mais.";
    await tx.jpItem.update({
      where: { id },
      data: {
        name,
        condition: cond(str(form, "condition")),
        quantity: Math.max(1, int(form, "quantity") ?? 1),
        weightG,
        photo: safeUrl(str(form, "photo", 600)),
        note: str(form, "note", 1000),
        mypCents: myp,
        ligaCents: liga,
        mypLink: safeUrl(str(form, "mypLink", 600)),
        ligaLink: safeUrl(str(form, "ligaLink", 600)),
        ...(price !== before.priceCents ? { priceCents: price, priceOverride: true, floorUsed: false } : {}),
      },
    });
    return null;
  });
  if (err) return { error: err };
  revalidateAll();
  revalidatePath(`/admin/japao/itens/${id}`);
  return { ok: true };
}

// ───────── Lista de envio da semana ─────────
/** "2026-12-26T18:00" digitado no horário de Brasília. */
function parseBrasilia(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function openListAction(_: State, form: FormData): Promise<State> {
  const closesAt = parseBrasilia(str(form, "closesAt", 20));
  if (!closesAt || closesAt.getTime() < Date.now() + 5 * 60_000) return { error: "Escolha data e hora de fechamento no futuro." };
  const res = await asAdmin(async (tx) => {
    if (await tx.jpShipList.findFirst({ where: { status: "ABERTA" } })) return "Já existe uma lista aberta. Feche-a antes de abrir outra.";
    const list = await tx.jpShipList.create({ data: { closesAt } });
    // congela os itens que já chegaram no fornecedor (pagos e fora de pacote)
    const items = await tx.jpItem.findMany({ where: { status: "ARMAZEM", packageId: null, paidAt: { not: null } }, select: { id: true, userId: true } });
    if (items.length) await tx.jpListItem.createMany({ data: items.map((i) => ({ listId: list.id, itemId: i.id, userId: i.userId })) });
    return items.length;
  });
  if (typeof res === "string") return { error: res };
  await logActivity("jp", `Abriu a lista de envio até ${closesAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (${res} itens elegíveis)`);
  revalidateAll();
  return { ok: true };
}

export async function updateListAction(form: FormData) {
  const id = str(form, "id", 50);
  const closesAt = parseBrasilia(str(form, "closesAt", 20));
  if (!closesAt) return;
  await asAdmin((tx) => tx.jpShipList.updateMany({ where: { id, status: "ABERTA" }, data: { closesAt } }));
  revalidateAll();
}

export async function closeListAction(form: FormData) {
  const id = str(form, "id", 50);
  const made = await asAdmin(async (tx) => {
    const list = await tx.jpShipList.findFirst({ where: { id, status: "ABERTA" } });
    if (!list) return 0;
    await tx.jpShipList.update({ where: { id }, data: { status: "FECHADA", closedAt: new Date() } });
    const entries = await tx.jpShipEntry.findMany({ where: { listId: id } });
    const groups = await tx.jpShipGroup.findMany({ where: { listId: id } });
    const selected = await tx.jpListItem.findMany({ where: { listId: id, selected: true } });
    // um pacote por grupo e um por cliente individual
    const bundles = new Map<string, { groupId: string | null; receiverId: string; users: string[] }>();
    for (const e of entries) {
      const g = e.groupId ? groups.find((x) => x.id === e.groupId) : null;
      const key = g ? `g:${g.id}` : `u:${e.userId}`;
      const b = bundles.get(key) ?? { groupId: g?.id ?? null, receiverId: g?.receiverId ?? e.userId, users: [] };
      b.users.push(e.userId);
      bundles.set(key, b);
    }
    let n = 0;
    let seq = await tx.jpPackage.count();
    for (const b of bundles.values()) {
      const itemIds = selected.filter((li) => b.users.includes(li.userId)).map((li) => li.itemId);
      const items = await tx.jpItem.findMany({ where: { id: { in: itemIds }, status: "NA_LISTA", packageId: null }, select: { id: true } });
      if (!items.length) continue;
      seq++;
      const pkg = await tx.jpPackage.create({ data: { code: `JP${String(seq).padStart(3, "0")}`, listId: id, groupId: b.groupId, receiverId: b.receiverId } });
      await tx.jpItem.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { packageId: pkg.id } });
      n++;
    }
    return n;
  });
  await logActivity("jp", `Fechou a lista de envio: ${made} pacote(s) montado(s)`);
  revalidateAll();
}

// ───────── Pacotes ─────────
export async function setFreightAction(_: State, form: FormData): Promise<State> {
  const id = str(form, "id", 50);
  const total = parseBRLToCents(str(form, "freight"));
  if (total == null || total <= 0) return { error: "Informe o frete real pago (R$)." };
  const err = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p) return "Pacote não encontrado.";
    if (!["ABERTO", "COBRANDO"].includes(p.status)) return "O pacote já foi despachado.";
    if (await tx.jpShipCharge.count({ where: { packageId: id, paidAt: { not: null } } })) return "Já há frete pago neste pacote: desfaça os pagamentos antes de mudar o valor.";
    const items = await tx.jpItem.findMany({ where: { packageId: id }, select: { userId: true, weightG: true } });
    if (!items.length) return "Pacote sem itens.";
    const users = [...new Set(items.map((i) => i.userId))];
    const weights = users.map((u) => items.filter((i) => i.userId === u).reduce((s, i) => s + i.weightG, 0));
    const parts = splitByWeight(total, weights); // rateio pelo peso dos itens de cada participante
    await tx.jpShipCharge.deleteMany({ where: { packageId: id } });
    await tx.jpShipCharge.createMany({ data: users.map((u, k) => ({ packageId: id, userId: u, weightG: weights[k], amountCents: parts[k] })) });
    await tx.jpPackage.update({ where: { id }, data: { shipTotalCents: total, status: "COBRANDO" } });
    return null;
  });
  if (err) return { error: err };
  await logActivity("jp", `Frete do pacote informado: R$ ${(total / 100).toFixed(2)}`);
  revalidateAll();
  revalidatePath(`/admin/japao/pacotes/${id}`);
  return { ok: true };
}

export async function chargePaidAction(form: FormData) {
  const id = str(form, "id", 50);
  const paid = form.get("paid") === "1";
  const pkgId = await asAdmin(async (tx) => {
    const c = await tx.jpShipCharge.findUnique({ where: { id } });
    if (!c) return null;
    const p = await tx.jpPackage.findUnique({ where: { id: c.packageId } });
    if (!p || p.status !== "COBRANDO") return c.packageId;
    await tx.jpShipCharge.update({ where: { id }, data: { paidAt: paid ? new Date() : null } });
    return c.packageId;
  });
  revalidateAll();
  if (pkgId) revalidatePath(`/admin/japao/pacotes/${pkgId}`);
}

export async function dispatchAction(_: State, form: FormData): Promise<State> {
  const id = str(form, "id", 50);
  const tracking = str(form, "tracking", 40).toUpperCase().replace(/\s/g, "");
  const cpf = onlyDigits(str(form, "cpf", 20));
  if (!/^[A-Z0-9]{8,30}$/.test(tracking)) return { error: "Código de rastreio inválido." };
  if (cpf.length !== 11) return { error: "CPF do destinatário deve ter 11 números." };
  const err = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p) return "Pacote não encontrado.";
    if (p.status !== "COBRANDO") return p.status === "ABERTO" ? "Informe o frete primeiro." : "Esse pacote já foi despachado.";
    const charges = await tx.jpShipCharge.findMany({ where: { packageId: id } });
    if (!charges.length || charges.some((c) => !c.paidAt)) return "O pacote só é despachado depois que todos pagarem o frete.";
    const now = new Date();
    await tx.jpPackage.update({ where: { id }, data: { tracking, recipientCpf: cpf, status: "ENVIADO", sentAt: now, cpfConfirmedAt: null } });
    await tx.jpItem.updateMany({ where: { packageId: id }, data: { status: "ENVIADO" } });
    return null;
  });
  if (err) return { error: err };
  await logActivity("jp", `Pacote despachado: ${tracking}`);
  revalidateAll();
  revalidatePath(`/admin/japao/pacotes/${id}`);
  return { ok: true };
}

export async function packageStatusAction(form: FormData) {
  const id = str(form, "id", 50);
  const status = str(form, "status", 20);
  if (!["ENVIADO", "NO_BRASIL", "ENTREGUE"].includes(status)) return;
  await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p || !["ENVIADO", "NO_BRASIL", "ENTREGUE"].includes(p.status)) return;
    await tx.jpPackage.update({ where: { id }, data: { status, deliveredAt: status === "ENTREGUE" ? new Date() : null } });
    await tx.jpItem.updateMany({ where: { packageId: id }, data: { status } });
  });
  revalidateAll();
  revalidatePath(`/admin/japao/pacotes/${id}`);
}

export async function markReminderAction(form: FormData) {
  const id = str(form, "id", 50);
  const which = str(form, "which", 5);
  await asAdmin((tx) => tx.jpPackage.update({ where: { id }, data: which === "72" ? { remind72At: new Date() } : { remind24At: new Date() } }));
  revalidatePath(`/admin/japao/pacotes/${id}`);
}

export async function adminCpfConfirmAction(form: FormData) {
  const id = str(form, "id", 50);
  const on = form.get("on") === "1";
  await asAdmin((tx) => tx.jpPackage.update({ where: { id }, data: { cpfConfirmedAt: on ? new Date() : null } }));
  revalidateAll();
  revalidatePath(`/admin/japao/pacotes/${id}`);
}

export async function removeFromPackageAction(form: FormData) {
  const id = str(form, "id", 50);
  const itemId = str(form, "itemId", 50);
  await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p || p.status !== "ABERTO") return;
    await tx.jpItem.updateMany({ where: { id: itemId, packageId: id }, data: { packageId: null, status: "ARMAZEM" } });
  });
  revalidateAll();
  revalidatePath(`/admin/japao/pacotes/${id}`);
}

export async function deletePackageAction(form: FormData) {
  const id = str(form, "id", 50);
  const ok = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p || !["ABERTO", "COBRANDO"].includes(p.status)) return false;
    if (await tx.jpShipCharge.count({ where: { packageId: id, paidAt: { not: null } } })) return false;
    // itens voltam a ficar guardados no fornecedor
    await tx.jpItem.updateMany({ where: { packageId: id }, data: { packageId: null, status: "ARMAZEM" } });
    await tx.jpShipCharge.deleteMany({ where: { packageId: id } });
    await tx.jpPackage.delete({ where: { id } });
    return true;
  });
  revalidateAll();
  if (ok) redirect("/admin/japao/pacotes");
}
