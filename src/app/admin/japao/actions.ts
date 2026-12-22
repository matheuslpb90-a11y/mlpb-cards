"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/activity";
import { parseBRLToCents } from "@/lib/money";
import { asAdmin, getJpConfig, saveJpConfig } from "@/lib/jp/db";
import { JP_CONDITIONS, JP_ITEM_MANUAL, parseDecimal } from "@/lib/jp/format";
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
  await saveJpConfig({ rate, buyerPct, marketPct, minMarginPct, costPerGram, pixKey: str(form, "pixKey", 200), motoArea: str(form, "motoArea", 120), sellerName: str(form, "sellerName", 120), sellerDoc: str(form, "sellerDoc", 30), sellerAddress: str(form, "sellerAddress", 200), sellerEmail: str(form, "sellerEmail", 120), cardOn: form.get("cardOn") === "on", cardFeePct: Math.max(0, Math.min(30, parseDecimal(str(form, "cardFeePct")) || 0)) });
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
    if (pkg && !["ABERTO", "ENVIADO", "NO_BRASIL"].includes(pkg.status) && weightG !== before.weightG) return "Os custos dessa caixa já foram lançados: o peso não muda mais.";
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
    const selected = await tx.jpListItem.findMany({ where: { listId: id, selected: true } });
    // uma caixa compartilhada com todos que escolheram compartilhar + uma caixa para cada "só minha"
    const boxes: { shared: boolean; users: string[] }[] = [];
    const sharedUsers = entries.filter((e) => e.shared).map((e) => e.userId);
    if (sharedUsers.length) boxes.push({ shared: true, users: sharedUsers });
    for (const e of entries.filter((x) => !x.shared)) boxes.push({ shared: false, users: [e.userId] });
    let n = 0;
    let seq = await tx.jpPackage.count();
    for (const b of boxes) {
      const itemIds = selected.filter((li) => b.users.includes(li.userId)).map((li) => li.itemId);
      const items = await tx.jpItem.findMany({ where: { id: { in: itemIds }, status: "NA_LISTA", packageId: null }, select: { id: true } });
      if (!items.length) continue;
      seq++;
      const pkg = await tx.jpPackage.create({ data: { code: `JP${String(seq).padStart(3, "0")}`, listId: id, shared: b.shared } });
      await tx.jpItem.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { packageId: pkg.id } });
      n++;
    }
    return n;
  });
  await logActivity("jp", `Fechou a lista de envio: ${made} caixa(s) montada(s)`);
  revalidateAll();
}

// ───────── Caixas (Japão → MLPB → cliente) ─────────
function revalidatePkg(id: string) {
  revalidateAll();
  revalidatePath(`/admin/japao/pacotes/${id}`);
}

/** A caixa saiu do Japão (rastreio internacional). */
export async function shipJapanAction(_: State, form: FormData): Promise<State> {
  const id = str(form, "id", 50);
  const tracking = str(form, "tracking", 40).toUpperCase().replace(/\s/g, "");
  if (!/^[A-Z0-9]{8,30}$/.test(tracking)) return { error: "Código de rastreio inválido." };
  const err = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p) return "Caixa não encontrada.";
    if (p.status !== "ABERTO") return "Essa caixa já saiu do Japão.";
    if (!(await tx.jpItem.count({ where: { packageId: id } }))) return "Caixa sem itens.";
    await tx.jpPackage.update({ where: { id }, data: { tracking, status: "ENVIADO", sentAt: new Date() } });
    await tx.jpItem.updateMany({ where: { packageId: id }, data: { status: "ENVIADO" } });
    return null;
  });
  if (err) return { error: err };
  await logActivity("jp", `Caixa saiu do Japão: ${tracking}`);
  revalidatePkg(id);
  return { ok: true };
}

/** A caixa chegou na MLPB. */
export async function arrivedAction(form: FormData) {
  const id = str(form, "id", 50);
  await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p || p.status !== "ENVIADO") return;
    await tx.jpPackage.update({ where: { id }, data: { status: "NO_BRASIL", arrivedAt: new Date() } });
    await tx.jpItem.updateMany({ where: { packageId: id }, data: { status: "NO_BRASIL" } });
  });
  revalidatePkg(id);
}

/** Volta um passo (engano do admin): A caminho → Montando; Chegou → A caminho (sem cobranças). */
export async function packageBackAction(form: FormData) {
  const id = str(form, "id", 50);
  await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p) return;
    if (p.status === "ENVIADO") {
      await tx.jpPackage.update({ where: { id }, data: { status: "ABERTO", tracking: "", sentAt: null } });
      await tx.jpItem.updateMany({ where: { packageId: id }, data: { status: "NA_LISTA" } });
    } else if (p.status === "NO_BRASIL" && !(await tx.jpShipCharge.count({ where: { packageId: id } }))) {
      await tx.jpPackage.update({ where: { id }, data: { status: "ENVIADO", arrivedAt: null } });
      await tx.jpItem.updateMany({ where: { packageId: id }, data: { status: "ENVIADO" } });
    }
  });
  revalidatePkg(id);
}

/**
 * Custos reais da caixa → uma cobrança por cliente:
 * frete internacional rateado pelo peso + imposto rateado pelo valor declarado (ienes) + frete nacional/entrega.
 */
export async function setCostsAction(_: State, form: FormData): Promise<State> {
  const id = str(form, "id", 50);
  const freight = parseBRLToCents(str(form, "freight"));
  const tax = str(form, "tax") ? parseBRLToCents(str(form, "tax")) : 0;
  if (freight == null || freight < 0) return { error: "Informe o frete internacional real (R$)." };
  if (tax == null || tax < 0) return { error: "Imposto inválido." };
  const err = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p) return "Caixa não encontrada.";
    if (!["NO_BRASIL", "COBRANDO"].includes(p.status)) return "Lance os custos quando a caixa chegar na MLPB.";
    if (await tx.jpShipCharge.count({ where: { packageId: id, OR: [{ paidAt: { not: null } }, { deliveryStatus: { not: "PENDENTE" } }] } }))
      return "Já há cobrança paga nesta caixa: desfaça os pagamentos antes de mudar os valores.";
    const items = await tx.jpItem.findMany({ where: { packageId: id }, select: { userId: true, weightG: true, yen: true, priceCents: true } });
    if (!items.length) return "Caixa sem itens.";
    const users = [...new Set(items.map((i) => i.userId))];
    const mine = (u: string) => items.filter((i) => i.userId === u);
    const weights = users.map((u) => mine(u).reduce((s, i) => s + i.weightG, 0));
    const yens = users.map((u) => mine(u).reduce((s, i) => s + i.yen, 0));
    const values = yens.some((y) => y > 0) ? yens : users.map((u) => mine(u).reduce((s, i) => s + i.priceCents, 0));
    const fParts = splitByWeight(freight, weights); // frete: pelo peso
    const tParts = splitByWeight(tax, values); // imposto: pelo valor dos itens
    const entries = p.listId ? await tx.jpShipEntry.findMany({ where: { listId: p.listId } }) : [];
    const rows = [];
    for (let k = 0; k < users.length; k++) {
      const u = users[k];
      const nat = parseBRLToCents(str(form, `national_${u}`) || "0");
      if (nat == null || nat < 0) return "Frete nacional inválido.";
      const d = str(form, `delivery_${u}`, 20);
      const delivery = ["CORREIOS", "MOTO", "RETIRADA"].includes(d) ? d : entries.find((e) => e.userId === u)?.delivery ?? "CORREIOS";
      rows.push({
        packageId: id,
        userId: u,
        weightG: weights[k],
        valueYen: yens[k],
        freightCents: fParts[k],
        taxCents: tParts[k],
        nationalCents: nat,
        amountCents: fParts[k] + tParts[k] + nat,
        delivery,
      });
    }
    await tx.jpShipCharge.deleteMany({ where: { packageId: id } });
    await tx.jpShipCharge.createMany({ data: rows });
    await tx.jpPackage.update({ where: { id }, data: { shipTotalCents: freight, taxTotalCents: tax, status: "COBRANDO" } });
    return null;
  });
  if (err) return { error: err };
  await logActivity("jp", `Custos da caixa lançados: frete R$ ${(freight / 100).toFixed(2)} · imposto R$ ${(tax / 100).toFixed(2)}`);
  revalidatePkg(id);
  return { ok: true };
}

export async function chargePaidAction(form: FormData) {
  const id = str(form, "id", 50);
  const paid = form.get("paid") === "1";
  const pkgId = await asAdmin(async (tx) => {
    const c = await tx.jpShipCharge.findUnique({ where: { id } });
    if (!c) return null;
    if (!paid && c.deliveryStatus !== "PENDENTE") return c.packageId; // já saiu: não desfaz o pagamento
    await tx.jpShipCharge.update({ where: { id }, data: { paidAt: paid ? new Date() : null } });
    return c.packageId;
  });
  if (pkgId) revalidatePkg(pkgId);
}

/** Entrega de um cliente: enviar (Correios com rastreio, moto ou liberar retirada), entregue, ou voltar um passo. */
export async function deliverAction(_: State, form: FormData): Promise<State> {
  const id = str(form, "id", 50);
  const step = str(form, "step", 10);
  const tracking = str(form, "tracking", 40).toUpperCase().replace(/\s/g, "");
  const res = await asAdmin(async (tx) => {
    const c = await tx.jpShipCharge.findUnique({ where: { id } });
    if (!c) return { error: "Cobrança não encontrada." };
    const items = { packageId: c.packageId, userId: c.userId };
    if (step === "enviar") {
      if (!c.paidAt) return { error: "Confirme o pagamento antes de enviar." };
      if (c.delivery === "CORREIOS" && !/^[A-Z0-9]{8,30}$/.test(tracking)) return { error: "Informe o código de rastreio dos Correios." };
      await tx.jpShipCharge.update({ where: { id }, data: { deliveryStatus: "ENVIADO", sentAt: new Date(), tracking: c.delivery === "CORREIOS" ? tracking : "" } });
      await tx.jpItem.updateMany({ where: items, data: { status: "SAIU" } });
    } else if (step === "entregue") {
      if (c.deliveryStatus !== "ENVIADO") return { error: "Marque o envio primeiro." };
      await tx.jpShipCharge.update({ where: { id }, data: { deliveryStatus: "ENTREGUE", deliveredAt: new Date() } });
      await tx.jpItem.updateMany({ where: items, data: { status: "ENTREGUE" } });
    } else if (step === "voltar") {
      if (c.deliveryStatus === "ENTREGUE") {
        await tx.jpShipCharge.update({ where: { id }, data: { deliveryStatus: "ENVIADO", deliveredAt: null } });
        await tx.jpItem.updateMany({ where: items, data: { status: "SAIU" } });
      } else if (c.deliveryStatus === "ENVIADO") {
        await tx.jpShipCharge.update({ where: { id }, data: { deliveryStatus: "PENDENTE", sentAt: null, tracking: "" } });
        await tx.jpItem.updateMany({ where: items, data: { status: "NO_BRASIL" } });
      }
    } else return { error: "Ação inválida." };
    // caixa entregue quando todos receberam
    const all = await tx.jpShipCharge.findMany({ where: { packageId: c.packageId }, select: { deliveryStatus: true } });
    const done = all.length > 0 && all.every((x) => x.deliveryStatus === "ENTREGUE");
    await tx.jpPackage.update({ where: { id: c.packageId }, data: done ? { status: "ENTREGUE", deliveredAt: new Date() } : { status: "COBRANDO", deliveredAt: null } });
    return { pkg: c.packageId };
  });
  if ("error" in res) return { error: res.error };
  revalidatePkg(res.pkg);
  return { ok: true };
}

export async function removeFromPackageAction(form: FormData) {
  const id = str(form, "id", 50);
  const itemId = str(form, "itemId", 50);
  await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p || p.status !== "ABERTO") return;
    await tx.jpItem.updateMany({ where: { id: itemId, packageId: id }, data: { packageId: null, status: "ARMAZEM" } });
  });
  revalidatePkg(id);
}

export async function deletePackageAction(form: FormData) {
  const id = str(form, "id", 50);
  const ok = await asAdmin(async (tx) => {
    const p = await tx.jpPackage.findUnique({ where: { id } });
    if (!p || p.status !== "ABERTO") return false;
    // itens voltam a ficar guardados no fornecedor
    await tx.jpItem.updateMany({ where: { packageId: id }, data: { packageId: null, status: "ARMAZEM" } });
    await tx.jpShipCharge.deleteMany({ where: { packageId: id } });
    await tx.jpPackage.delete({ where: { id } });
    return true;
  });
  revalidateAll();
  if (ok) redirect("/admin/japao/pacotes");
}
