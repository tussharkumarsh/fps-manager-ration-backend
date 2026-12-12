import type { MachineDistributionEntries } from "../types";

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** A real calendar date as "YYYY-MM-DD"; anything else -> "". */
function isoDate(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : "";
}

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
      permitNo: typeof v.permitNo === "string" || typeof v.permitNo === "number" ? String(v.permitNo).trim().slice(0, 50) : "",
      permitDate: isoDate(v.permitDate),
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
