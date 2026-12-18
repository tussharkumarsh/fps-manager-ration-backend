import test from "node:test";
import assert from "node:assert/strict";

import { ledgerWithStock, monthStock, stockOverMonths, sumSales, sumStock, type StockFigure } from "../src/lib/stockFigures";
import type { GovStockRegisterEntry, InventoryItem, InventoryLedgerEntry } from "../src/types";

const reg = (commodity: string, opening: number, received: number, issued: number, extra: Partial<GovStockRegisterEntry> = {}): GovStockRegisterEntry => ({
  fpsId: "F", year: "2026", month: "4", commodity, unit: "Kgs", alloted: 0, opening,
  receivedRegular: received, receivedExtra: 0, receivedMoved: 0, issued, closing: opening + received - issued, fetchedAt: "", ...extra,
});
const none = sumSales([]);
const row = (list: StockFigure[], key: string) => {
  const f = list.find((x) => x.key === key)!;
  return [f.source, f.opening, f.received, f.distributed, f.closing];
};

test("monthStock takes every figure from the register, not from the allotment", () => {
  // April 2026: one allocation handed out over three months.
  const out = monthStock(
    [reg("Wheat", -497, 20166, 19823), reg("FRice", 10, 5, 4), reg("Rice", 1, 2, 3), reg("SAREE", 0, 94, 14), reg("Wheat-PMGKAY", 7, 7, 7)],
    [{ commodity: "Wheat", receivedQty: 6554 }],
    { ...none, wheat: 1 }
  );
  assert.deepEqual(row(out, "wheat"), ["register", -497, 20166, 19823, -154]);
  assert.deepEqual(row(out, "rice"), ["register", 11, 7, 7, 11]);
  assert.deepEqual(row(out, "saree"), ["register", 0, 94, 14, 80]);
  // A commodity with no column is its own figure, named as the register names it.
  assert.deepEqual(row(out, "wheat-pmgkay"), ["register", 7, 7, 7, 7]);
  assert.equal(out.find((f) => f.key === "wheat-pmgkay")!.name, "Wheat-PMGKAY");
  // Nothing at all for jowar that month: no figure for it.
  assert.equal(out.find((f) => f.key === "jowar"), undefined);
  assert.deepEqual(out.map((f) => f.key), ["wheat", "rice", "saree", "wheat-pmgkay"]);
});

test("monthStock lists whatever commodity was allotted or sold, columns or not", () => {
  const out = monthStock([], [{ commodity: "Bajra", receivedQty: 50 }], sumSales([{ wheat: 0, extraItems: { Bajra: 12, Maize: 3 } }]));
  assert.deepEqual(row(out, "bajra"), ["allotment", 0, 50, 12, 38]);
  assert.deepEqual(row(out, "maize"), ["allotment", 0, 0, 3, -3]);
  assert.deepEqual(out.map((f) => f.key), ["bajra", "maize"]);
});

test("monthStock falls back to the allotment for a commodity the register lacks", () => {
  const out = monthStock([reg("Wheat", 5, 100, 90)], [{ commodity: "Sugar", receivedQty: 40 }], { sugar: 10 });
  assert.deepEqual(row(out, "wheat"), ["register", 5, 100, 90, 15]);
  assert.deepEqual(row(out, "sugar"), ["allotment", 0, 40, 10, 30]);
});

test("monthStock without a register says its figures are the allotment", () => {
  const out = monthStock([], [{ commodity: "Wheat", receivedQty: 2358 }, { commodity: "Wheat", receivedQty: 1144 }], { ...none, wheat: 100 });
  assert.deepEqual(row(out, "wheat"), ["allotment", 0, 3502, 100, 3402]);
});

test("stockOverMonths adds what came in and went out, and keeps the latest closing", () => {
  const aug = monthStock([reg("Wheat", -265, 4100, 4195)], [], none); // closes at -360
  const sep = monthStock([reg("Wheat", 22, 2543, 2628)], [], none); // the government reset the opening
  const dec = monthStock([], [{ commodity: "Wheat", receivedQty: 3502 }], { ...none, wheat: 10 });
  assert.deepEqual(row(stockOverMonths([aug, sep, dec]), "wheat"), ["register", -265, 6643, 6833, -63]);
  assert.deepEqual(stockOverMonths([]), []);
});

test("sumStock adds shops and marks a total that mixes register and allotment", () => {
  const a = monthStock([reg("Wheat", 5, 100, 90)], [], none);
  const b = monthStock([], [{ commodity: "Wheat", receivedQty: 50 }], { ...none, wheat: 20 });
  assert.deepEqual(row(sumStock([a, b]), "wheat"), ["mixed", 5, 150, 110, 45]);
  assert.equal(row(sumStock([a, a]), "wheat")[0], "register");
});

test("ledgerWithStock fills commodity items and leaves the dealer's own ones", () => {
  const item = (id: string, name: string, txField: InventoryItem["txField"]): InventoryItem => ({ id, name, unit: "Kg", txField, active: true });
  const items = [item("W", "Wheat", "wheat"), item("S", "Saree Kit", ""), item("B", "Bags", "")];
  const ledger = items.map((i): InventoryLedgerEntry => ({ fpsId: "F", year: "2026", month: "7", itemId: i.id, opening: 0, received: 9, distributed: 1, closing: 8 }));
  const pick = (stock: StockFigure[]) => ledgerWithStock(items, ledger, stock).map((r) => [r.itemId, r.source, r.received, r.closing]);

  assert.deepEqual(pick(monthStock([reg("Wheat", 5, 100, 90), reg("SAREE", 0, 94, 14)], [], none)), [
    ["W", "register", 100, 15], ["S", "register", 94, 80], ["B", "manual", 9, 8],
  ]);
  assert.deepEqual(pick(monthStock([], [{ commodity: "Wheat", receivedQty: 50 }], none)), [
    ["W", "allotment", 50, 50], ["S", "manual", 9, 8], ["B", "manual", 9, 8],
  ]);
});
