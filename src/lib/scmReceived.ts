import type { InventoryItem, InventoryLedgerEntry, InventoryMonthlySummary, ScmInventoryTransaction } from "../types";

/**
 * A dealer's month ledger with "received" taken from the stored SCM summary
 * (summed across schemes) for the commodities ePOS sells — the figure the
 * dealer's own screens show. Other items (e.g. Saree Kit) keep their
 * hand-entered received quantity.
 */
export function withScmReceived(
  items: InventoryItem[],
  ledger: InventoryLedgerEntry[],
  summary: Pick<InventoryMonthlySummary, "commodity" | "receivedQty">[]
): InventoryLedgerEntry[] {
  const received = new Map<string, number>();
  for (const s of summary) {
    const key = s.commodity.trim().toLowerCase();
    received.set(key, (received.get(key) ?? 0) + (s.receivedQty || 0));
  }
  const txFieldOf = new Map(items.map((i) => [i.id, i.txField]));
  return ledger.map((entry) => {
    const txField = txFieldOf.get(entry.itemId);
    if (!txField) return entry;
    const qty = received.get(txField) ?? 0;
    return { ...entry, received: qty, closing: qty - entry.distributed };
  });
}

/** How many allotment figures differ between what was stored and what the portal says now (added, changed or gone). */
export function countAllotmentChanges(
  stored: Pick<ScmInventoryTransaction, "sourceIdentifier" | "receivedQty">[],
  portal: Pick<ScmInventoryTransaction, "sourceIdentifier" | "receivedQty">[]
): number {
  const before = new Map(stored.map((r) => [r.sourceIdentifier, r.receivedQty]));
  const now = new Map(portal.map((r) => [r.sourceIdentifier, r.receivedQty]));
  return Array.from(new Set([...before.keys(), ...now.keys()])).filter((id) => before.get(id) !== now.get(id)).length;
}
