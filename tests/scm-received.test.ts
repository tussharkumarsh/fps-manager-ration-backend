import test from "node:test";
import assert from "node:assert/strict";

import { countAllotmentChanges } from "../src/lib/scmReceived";

test("countAllotmentChanges counts added, changed and removed figures", () => {
  const r = (sourceIdentifier: string, receivedQty: number) => ({ sourceIdentifier, receivedQty });
  assert.equal(countAllotmentChanges([r("a", 1), r("b", 2)], [r("b", 2), r("a", 1)]), 0);
  assert.equal(countAllotmentChanges([r("a", 1), r("b", 2), r("c", 3)], [r("a", 1), r("b", 5), r("d", 4)]), 3);
});
