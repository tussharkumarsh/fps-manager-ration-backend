import test from "node:test";
import assert from "node:assert/strict";

import { assertQuantities, isBlankRegister, keepSavedQuantities } from "../src/lib/blankGuard";
import type { Transaction } from "../src/types";

const tx = (receiptNo: string, q: Partial<Transaction> = {}): Transaction => ({
  id: receiptNo, slNo: 1, srcNo: "S", scheme: "PHH", availType: "OTP", receiptNo, date: "2026-11-06 10:00",
  wheat: 0, rice: 0, sugar: 0, saree: 0, jowar: 0, amount: 0, portability: "Self", ...q,
});
const many = (n: number, q: Partial<Transaction>) => Array.from({ length: n }, (_, i) => tx(String(i), q));

test("a month that comes back without quantities is refused, whatever its amounts", () => {
  assert.throws(() => assertQuantities(many(450, { amount: 20 })), /450 of 450 records without quantities/);
  assert.throws(() => assertQuantities([...many(80, { wheat: 5 }), ...many(20, {})]), /20 of 100/);
});

test("good answers, an empty month and the odd blank record pass", () => {
  assert.doesNotThrow(() => assertQuantities(many(450, { rice: 5 })));
  assert.doesNotThrow(() => assertQuantities([]));
  assert.doesNotThrow(() => assertQuantities([...many(99, { saree: 1 }), tx("x")]));
  assert.doesNotThrow(() => assertQuantities(many(3, { extraItems: { Bajra: 2 } })));
});

test("a receipt that came back blank keeps its saved quantities", () => {
  const out = keepSavedQuantities([tx("1"), tx("2", { wheat: 7 }), tx("3")], [tx("1", { wheat: 5 }), tx("2", { wheat: 6 }), tx("3")]);
  assert.deepEqual(out.map((t) => t.wheat), [5, 7, 0]); // saved; corrected by the portal; never known
});

test("isBlankRegister spots a register without any figure", () => {
  const e = { opening: 0, receivedRegular: 0, receivedExtra: 0, receivedMoved: 0, issued: 0, closing: 0 };
  assert.equal(isBlankRegister([e, e]), true);
  assert.equal(isBlankRegister([e, { ...e, opening: -247.5 }]), false);
});
