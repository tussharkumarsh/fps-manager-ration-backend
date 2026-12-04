import type { ScmInventoryTransaction } from "../types";

/** How many allotment figures differ between what was stored and what the portal says now (added, changed or gone). */
export function countAllotmentChanges(
  stored: Pick<ScmInventoryTransaction, "sourceIdentifier" | "receivedQty">[],
  portal: Pick<ScmInventoryTransaction, "sourceIdentifier" | "receivedQty">[]
): number {
  const before = new Map(stored.map((r) => [r.sourceIdentifier, r.receivedQty]));
  const now = new Map(portal.map((r) => [r.sourceIdentifier, r.receivedQty]));
  return Array.from(new Set([...before.keys(), ...now.keys()])).filter((id) => before.get(id) !== now.get(id)).length;
}
