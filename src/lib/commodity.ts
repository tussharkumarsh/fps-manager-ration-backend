export type TxField = "wheat" | "rice" | "sugar" | "saree" | "jowar";

/**
 * The government portals name the same commodity differently across months
 * and reports (e.g. "FRice" for fortified rice until June 2026, "Rice"
 * after; "Saree Kit" vs "SAREE"). Every place that groups or matches by
 * commodity goes through this so carry-forward chains and the local
 * transaction mapping don't break on a rename.
 */
const CANONICAL: Record<string, string> = {
  wheat: "Wheat",
  rice: "Rice",
  frice: "Rice",
  "f.rice": "Rice",
  "f rice": "Rice",
  "fortified rice": "Rice",
  sugar: "Sugar",
  jowar: "Jowar",
  saree: "SAREE",
  "saree kit": "SAREE",
};

const TX_FIELD: Record<string, TxField> = {
  Wheat: "wheat",
  Rice: "rice",
  Sugar: "sugar",
  Jowar: "jowar",
  SAREE: "saree",
};

export const TX_FIELD_TO_COMMODITY: Record<TxField, string> = {
  wheat: "Wheat",
  rice: "Rice",
  sugar: "Sugar",
  jowar: "Jowar",
  saree: "SAREE",
};

export function normalizeCommodity(name: string): string {
  const trimmed = (name || "").trim().replace(/\s+/g, " ");
  return CANONICAL[trimmed.toLowerCase()] ?? trimmed;
}

export function txFieldForCommodity(name: string): TxField | null {
  return TX_FIELD[normalizeCommodity(name)] ?? null;
}

/** The five commodities with their own transaction column, in display order. */
export const TX_FIELDS: TxField[] = ["wheat", "rice", "sugar", "jowar", "saree"];

/**
 * The key a commodity's stock and sales are grouped under: its transaction
 * field for the five that have one ("FRice" -> "rice"), otherwise its
 * normalized name in lower case ("Wheat-PMGKAY" -> "wheat-pmgkay"). The
 * frontend's canonicalCommodity gives the same keys, so a commodity the
 * portal starts sending shows up everywhere without a code change.
 */
export function stockKeyOf(name: string): string {
  const normalized = normalizeCommodity(name);
  return TX_FIELD[normalized] ?? normalized.toLowerCase();
}

/** Known commodities first (wheat, rice, sugar, jowar, saree), then any other by name. */
export function compareStockKeys(a: string, b: string): number {
  const ia = TX_FIELDS.indexOf(a as TxField);
  const ib = TX_FIELDS.indexOf(b as TxField);
  return (ia === -1 ? TX_FIELDS.length : ia) - (ib === -1 ? TX_FIELDS.length : ib) || a.localeCompare(b);
}

/**
 * Every quantity a transaction handed out, by stock key: the five columns
 * plus extraItems (commodities the portal sent that have no column). Zero
 * quantities are left out.
 */
export function salesOf(
  t: Partial<Record<TxField, number>> & { extraItems?: Record<string, number> | null }
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const field of TX_FIELDS) {
    const q = t[field] || 0;
    if (q) out[field] = (out[field] || 0) + q;
  }
  for (const [name, q] of Object.entries(t.extraItems ?? {})) {
    if (!q) continue;
    const key = stockKeyOf(name);
    out[key] = (out[key] || 0) + q;
  }
  return out;
}
