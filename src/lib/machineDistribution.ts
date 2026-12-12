import type { MachineDistributionEntries } from "../types";

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Coerces client-sent machine distribution entries into
 * { item: { opening, allotted, distributed } } with finite numbers. A blank
 * or missing opening stays null (it then comes from the previous month).
 */
export function sanitizeMachineEntries(raw: unknown): MachineDistributionEntries {
  const entries: MachineDistributionEntries = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return entries;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const item = key.trim().toLowerCase();
    if (!item) continue;
    const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    const opening = v.opening === null || v.opening === undefined || v.opening === "" ? null : Number(v.opening);
    entries[item] = {
      opening: opening !== null && Number.isFinite(opening) ? opening : null,
      allotted: num(v.allotted),
      distributed: num(v.distributed),
    };
  }
  return entries;
}

/** "11" / "011" / 11 -> "11"; anything that isn't a month 1-12 -> null. */
export function normalizeMonth(raw: unknown): string | null {
  const m = parseInt(String(raw ?? ""), 10);
  return m >= 1 && m <= 12 ? String(m) : null;
}
