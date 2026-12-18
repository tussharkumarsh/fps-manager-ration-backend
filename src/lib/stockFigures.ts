import { compareStockKeys, normalizeCommodity, salesOf, stockKeyOf, TX_FIELD_TO_COMMODITY, type TxField } from "./commodity";
import type { GovStockRegisterEntry, InventoryItem, InventoryLedgerEntry, InventoryMonthlySummary } from "../types";

/**
 * A shop's stock per commodity for a ration month.
 *
 * The government's stock register is the truth: what was really received
 * (an allotment is only what was assigned), for the whole allocation even
 * when it ran over several months, with opening and closing. A commodity the
 * month's register doesn't have falls back to the SCM allotment and our own
 * sales, and says so.
 *
 * The commodities are whatever the saved data holds: the register's, the
 * allotment's and the sales' (extraItems included). Nothing is listed by
 * hand, and a commodity with nothing at all that month is left out.
 */

/** "mixed": a total over dealers of whom only some have the month's register. */
export type StockSource = "register" | "allotment" | "mixed";

export interface StockFigure {
  /** Stock key (see stockKeyOf): "wheat", "rice", … or e.g. "wheat-pmgkay". */
  key: string;
  /** The commodity's name as the portal gives it, e.g. "Wheat" or "Wheat-PMGKAY". */
  name: string;
  /** Unit as the register gives it ("" when unknown). */
  unit: string;
  source: StockSource;
  allotted: number;
  opening: number;
  /** Stock that came in; with source "allotment" it is the allotted quantity. */
  received: number;
  distributed: number;
  /** Register closing; with source "allotment", allotted − distributed. */
  closing: number;
}

/** Sold quantity per stock key. */
export type Sales = Record<string, number>;

const DEFAULT_UNIT: Record<string, string> = { wheat: "Kg", rice: "Kg", sugar: "Kg", jowar: "Kg", saree: "Pkts" };

const isEmpty = (f: StockFigure) => !f.allotted && !f.opening && !f.received && !f.distributed && !f.closing;
const sortFigures = (list: StockFigure[]) => list.sort((a, b) => compareStockKeys(a.key, b.key));

function nameOf(key: string, raw?: string): string {
  return TX_FIELD_TO_COMMODITY[key as TxField] ?? (raw ? normalizeCommodity(raw) : key);
}

export function sumSales(txns: Parameters<typeof salesOf>[0][]): Sales {
  const out: Sales = {};
  for (const t of txns) {
    for (const [key, q] of Object.entries(salesOf(t))) out[key] = (out[key] || 0) + q;
  }
  return out;
}

export function monthStock(
  register: GovStockRegisterEntry[],
  scm: Pick<InventoryMonthlySummary, "commodity" | "receivedQty">[],
  sales: Sales
): StockFigure[] {
  const figures = new Map<string, StockFigure>();
  const blank = (key: string, source: StockSource, raw?: string, unit?: string): StockFigure => ({
    key, name: nameOf(key, raw), unit: unit || DEFAULT_UNIT[key] || "", source,
    allotted: 0, opening: 0, received: 0, distributed: 0, closing: 0,
  });

  for (const e of register) {
    const key = stockKeyOf(e.commodity);
    const f = figures.get(key) ?? blank(key, "register", e.commodity, (e.unit || "").trim());
    f.allotted += e.alloted || 0;
    f.opening += e.opening || 0;
    f.received += (e.receivedRegular || 0) + (e.receivedExtra || 0) + (e.receivedMoved || 0);
    f.distributed += e.issued || 0;
    f.closing += e.closing || 0;
    figures.set(key, f);
  }

  // Anything the register doesn't cover: the allotment, less our own sales.
  const allotted = new Map<string, { qty: number; raw: string }>();
  for (const r of scm) {
    const key = stockKeyOf(r.commodity);
    if (figures.has(key)) continue;
    const prev = allotted.get(key);
    allotted.set(key, { qty: (prev?.qty ?? 0) + (r.receivedQty || 0), raw: prev?.raw ?? r.commodity });
  }
  for (const key of new Set([...allotted.keys(), ...Object.keys(sales)])) {
    if (figures.has(key)) continue;
    const qty = allotted.get(key)?.qty ?? 0;
    const sold = sales[key] || 0;
    figures.set(key, { ...blank(key, "allotment", allotted.get(key)?.raw), allotted: qty, received: qty, distributed: sold, closing: qty - sold });
  }

  return sortFigures([...figures.values()].filter((f) => !isEmpty(f)));
}

/**
 * One shop's stock over several months (oldest first): what came in and went
 * out in all of them, and the latest closing as what is left now. The
 * government resets openings now and then, so the closing can't be added up.
 * Months known only by their allotment count just their sales.
 */
export function stockOverMonths(months: StockFigure[][]): StockFigure[] {
  const keys = new Set(months.flatMap((m) => m.map((f) => f.key)));
  const out: StockFigure[] = [];
  for (const key of keys) {
    const own = months.map((m) => m.find((f) => f.key === key)).filter((f): f is StockFigure => !!f);
    const registered = own.filter((f) => f.source === "register");
    const total = (pick: (f: StockFigure) => number, list: StockFigure[]) => list.reduce((s, f) => s + pick(f), 0);
    const latest = own[own.length - 1];
    if (registered.length === 0) {
      out.push({
        ...latest, source: "allotment",
        allotted: total((f) => f.allotted, own), opening: total((f) => f.opening, own),
        received: total((f) => f.received, own), distributed: total((f) => f.distributed, own),
        closing: total((f) => f.closing, own),
      });
      continue;
    }
    out.push({
      ...registered[registered.length - 1],
      source: "register",
      allotted: total((f) => f.allotted, registered),
      opening: registered[0].opening,
      received: total((f) => f.received, registered),
      distributed: total((f) => f.distributed, own),
      closing: registered[registered.length - 1].closing,
    });
  }
  return sortFigures(out.filter((f) => !isEmpty(f)));
}

/** The same figures added up across shops. */
export function sumStock(lists: StockFigure[][]): StockFigure[] {
  const keys = new Set(lists.flatMap((l) => l.map((f) => f.key)));
  const out: StockFigure[] = [];
  for (const key of keys) {
    const all = lists.map((l) => l.find((f) => f.key === key)).filter((f): f is StockFigure => !!f);
    const sources = new Set(all.map((f) => f.source));
    const total = (pick: (f: StockFigure) => number) => all.reduce((s, f) => s + pick(f), 0);
    out.push({
      ...all[0],
      // A shop without the commodity at all doesn't make the total mixed.
      source: sources.size === 1 ? all[0].source : "mixed",
      allotted: total((f) => f.allotted),
      opening: total((f) => f.opening),
      received: total((f) => f.received),
      distributed: total((f) => f.distributed),
      closing: total((f) => f.closing),
    });
  }
  return sortFigures(out.filter((f) => !isEmpty(f)));
}

/** The commodity an inventory item stands for, e.g. "Saree Kit" -> saree, "Bajra" -> bajra. */
export function stockKeyOfItem(item: Pick<InventoryItem, "name" | "txField">): string {
  return item.txField || stockKeyOf(item.name);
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
