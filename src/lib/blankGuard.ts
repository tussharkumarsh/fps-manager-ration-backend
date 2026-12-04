import type { GovStockRegisterEntry, Transaction } from "../types";

/**
 * The ePOS portal sometimes answers with the right records but without their
 * quantities. (On 3 Dec 2026 all 450 of one shop's November receipts came
 * back that way and replaced the good ones.) A receipt always hands something
 * out, so a blank one is the portal's fault and must never replace saved data.
 */

/** More blanks than this share of the records means the whole answer can't be trusted. */
const MAX_BLANK_SHARE = 0.1;

export function hasQuantity(t: Pick<Transaction, "wheat" | "rice" | "sugar" | "saree" | "jowar" | "extraItems">): boolean {
  return [t.wheat, t.rice, t.sugar, t.saree, t.jowar, ...Object.values(t.extraItems ?? {})].some((q) => (q || 0) !== 0);
}

/** Throws when too many of the fetched records have no quantities to save any of them. */
export function assertQuantities(fetched: Transaction[]): void {
  const blank = fetched.filter((t) => !hasQuantity(t)).length;
  if (blank > fetched.length * MAX_BLANK_SHARE) {
    throw new Error(`The ePOS portal sent ${blank} of ${fetched.length} records without quantities; nothing was changed, try again later`);
  }
}

/** The fetched records, with the saved copy of any receipt that came back blank this time. */
export function keepSavedQuantities(fetched: Transaction[], saved: Transaction[]): Transaction[] {
  const good = new Map(saved.filter(hasQuantity).map((t) => [t.receiptNo, t]));
  return fetched.map((t) => (hasQuantity(t) ? t : good.get(t.receiptNo) ?? t));
}

type RegisterFigures = Pick<GovStockRegisterEntry, "opening" | "receivedRegular" | "receivedExtra" | "receivedMoved" | "issued" | "closing">;

/** A stock register without a single figure in it. */
export function isBlankRegister(entries: RegisterFigures[]): boolean {
  return entries.every((e) => !e.opening && !e.receivedRegular && !e.receivedExtra && !e.receivedMoved && !e.issued && !e.closing);
}
