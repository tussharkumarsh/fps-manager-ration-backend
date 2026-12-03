import test from "node:test";
import assert from "node:assert/strict";

import { countAllotmentChanges, withScmReceived } from "../src/lib/scmReceived";
import type { InventoryItem, InventoryLedgerEntry } from "../src/types";

const item = (id: string, txField: InventoryItem["txField"]): InventoryItem => ({ id, name: id, unit: "Kg", txField, active: true });
const entry = (itemId: string, received: number, distributed: number): InventoryLedgerEntry => ({
  fpsId: "F", year: "2026", month: "11", itemId, opening: 0, received, distributed, closing: received - distributed,
});

test("withScmReceived sums the stored SCM receipts across schemes for ePOS commodities", () => {
  const out = withScmReceived(
    [item("W", "wheat"), item("J", "jowar"), item("S", "")],
    [entry("W", 0, 3360.5), entry("J", 99, 10), entry("S", 5, 2)],
    [
      { commodity: "Wheat", receivedQty: 2358 },
      { commodity: "Wheat", receivedQty: 1155 },
      { commodity: "SAREE", receivedQty: 400 },
    ]
  );
  assert.deepEqual(out.map((e) => [e.itemId, e.received, e.distributed, e.closing]), [
    ["W", 3513, 3360.5, 152.5],
    ["J", 0, 10, -10], // nothing received from SCM: never the old hand-entered figure
    ["S", 5, 2, 3], // not an ePOS commodity: hand-entered figure kept
  ]);
});

test("countAllotmentChanges counts added, changed and removed figures", () => {
  const r = (sourceIdentifier: string, receivedQty: number) => ({ sourceIdentifier, receivedQty });
  assert.equal(countAllotmentChanges([r("a", 1), r("b", 2)], [r("b", 2), r("a", 1)]), 0);
  assert.equal(countAllotmentChanges([r("a", 1), r("b", 2), r("c", 3)], [r("a", 1), r("b", 5), r("d", 4)]), 3);
});
