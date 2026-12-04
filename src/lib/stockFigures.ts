import { normalizeCommodity, txFieldForCommodity, type TxField } from "./commodity";
import type { GovStockRegisterEntry, InventoryItem, InventoryLedgerEntry, InventoryMonthlySummary } from "../types";

/**
 * A shop's stock per commodity for a ration month.
 *
 * The government's stock register is the truth: what was really received
 * (an allotment is only what was assigned), for the whole allocation even
 * when it ran over several months, with opening and closing. A month whose
 * register isn't saved yet falls back to the SCM allotment, and says so.
 */

export const STOCK_KEYS: TxField[] = ["wheat", "rice", "sugar", "jowar", "saree"];

/** "mixed": a total over dealers of whom only some have the month's register. */
export type StockSource = "register" | "allotment" | "mixed";

export interface StockFigure {
  key: TxField;
  source: StockSource;
  allotted: number;
  opening: number;
  /** Stock that came in; with source "allotment" it is the allotted quantity. */
  received: number;
  distributed: number;
  /** Register closing; with source "allotment", allotted − distributed. */
  closing: number;
}

type Sales = Record<TxField, number>;

export function sumSales(txns: Partial<Sales>[]): Sales {
  const out: Sales = { wheat: 0, rice: 0, sugar: 0, jowar: 0, saree: 0 };
  for (const t of txns) for (const k of STOCK_KEYS) out[k] += t[k] || 0;
  return out;
}

export function monthStock(
  register: GovStockRegisterEntry[],
  scm: Pick<InventoryMonthlySummary, "commodity" | "receivedQty">[],
  sales: Sales
): StockFigure[] {
  if (register.length > 0) {
    return STOCK_KEYS.map((key) => {
      const f: StockFigure = { key, source: "register", allotted: 0, opening: 0, received: 0, distributed: 0, closing: 0 };
      for (const e of register) {
        if (txFieldForCommodity(e.commodity) !== key) continue;
        f.allotted += e.alloted || 0;
        f.opening += e.opening || 0;
        f.received += (e.receivedRegular || 0) + (e.receivedExtra || 0) + (e.receivedMoved || 0);
        f.distributed += e.issued || 0;
        f.closing += e.closing || 0;
      }
      return f;
    });
  }
  return STOCK_KEYS.map((key) => {
    const allotted = scm.reduce((s, r) => s + (txFieldForCommodity(r.commodity) === key ? r.receivedQty || 0 : 0), 0);
    return { key, source: "allotment", allotted, opening: 0, received: allotted, distributed: sales[key], closing: allotted - sales[key] };
  });
}

/**
 * One shop's stock over several months (oldest first): what came in and went
 * out in all of them, and the latest closing as what is left now. The
 * government resets openings now and then, so the closing can't be added up.
 * Months known only by their allotment count just their sales.
 */
export function stockOverMonths(months: StockFigure[][]): StockFigure[] {
  const withRegister = months.filter((m) => m.some((f) => f.source === "register"));
  if (withRegister.length === 0) return months.length > 0 ? sumStock(months) : monthStock([], [], sumSales([]));
  return STOCK_KEYS.map((key) => {
    const of = (m: StockFigure[]) => m.find((f) => f.key === key)!;
    const total = (pick: (f: StockFigure) => number, list: StockFigure[][]) => list.reduce((s, m) => s + pick(of(m)), 0);
    return {
      key,
      source: "register",
      allotted: total((f) => f.allotted, withRegister),
      opening: of(withRegister[0]).opening,
      received: total((f) => f.received, withRegister),
      distributed: total((f) => f.distributed, months),
      closing: of(withRegister[withRegister.length - 1]).closing,
    };
  });
}

/** The same figures added up across shops. */
export function sumStock(lists: StockFigure[][]): StockFigure[] {
  return STOCK_KEYS.map((key) => {
    const all = lists.map((l) => l.find((f) => f.key === key)!);
    const sources = new Set(all.map((f) => f.source));
    const total = (pick: (f: StockFigure) => number) => all.reduce((s, f) => s + pick(f), 0);
    return {
      key,
      source: sources.size === 1 ? all[0].source : "mixed",
      allotted: total((f) => f.allotted),
      opening: total((f) => f.opening),
      received: total((f) => f.received),
      distributed: total((f) => f.distributed),
      closing: total((f) => f.closing),
    };
  });
}

/** The commodity an inventory item stands for, e.g. "Saree Kit" -> saree; null for a dealer's own item. */
export function stockKeyOfItem(item: Pick<InventoryItem, "name" | "txField">): TxField | null {
  return item.txField || txFieldForCommodity(normalizeCommodity(item.name));
}

/**
 * A dealer's month ledger with the stock figures in place of the stored
 * ones. Without a register, an item the SCM portal allotted nothing for
 * (e.g. sarees) keeps its hand-entered figures.
 */
export function ledgerWithStock(
  items: InventoryItem[],
  ledger: InventoryLedgerEntry[],
  stock: StockFigure[]
): (InventoryLedgerEntry & { source: StockSource | "manual" })[] {
  const itemById = new Map(items.map((i) => [i.id, i]));
  return ledger.map((entry) => {
    const item = itemById.get(entry.itemId);
    const key = item ? stockKeyOfItem(item) : null;
    const f = key ? stock.find((x) => x.key === key) : undefined;
    if (!f || (f.source !== "register" && !item?.txField && f.received === 0)) return { ...entry, source: "manual" };
    return { ...entry, opening: f.opening, received: f.received, distributed: f.distributed, closing: f.closing, source: f.source };
  });
}
