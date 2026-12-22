import "server-only";
import { parseBRLToCents } from "../money";
import { parseDecimal } from "./format";

export type PriceForm = { yen: number; weightG: number; mypCents: number; ligaCents: number; overrideCents: number | null };

const val = (f: FormData | URLSearchParams, k: string) => String(f.get(k) ?? "").trim().slice(0, 40);

/** Lê ienes, peso, referências e preço manual do formulário de cotação (admin). */
export function readPriceForm(form: FormData | URLSearchParams): PriceForm | string {
  const yenN = parseDecimal(val(form, "yen"));
  if (yenN == null) return "Informe o preço em ienes.";
  const myp = val(form, "myp") ? parseBRLToCents(val(form, "myp")) : 0;
  const liga = val(form, "liga") ? parseBRLToCents(val(form, "liga")) : 0;
  if (myp == null || liga == null) return "Preço de referência inválido.";
  const ov = val(form, "override");
  const overrideCents = ov ? parseBRLToCents(ov) : null;
  if (ov && (overrideCents == null || overrideCents <= 0)) return "Preço final manual inválido.";
  return { yen: Math.round(yenN), weightG: Math.max(0, Math.round(parseDecimal(val(form, "weightG")) ?? 0)), mypCents: myp, ligaCents: liga, overrideCents };
}
