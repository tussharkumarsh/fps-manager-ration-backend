import type { GoshwaraStartEntries } from "../types";

/** The most items one month's start stock may carry (the register has a handful). */
const MAX_ITEMS = 50;

/** A finite number, else 0. The register's balances can be negative, so the sign is kept. */
function figure(raw: unknown): number {
  if (raw === "" || raw === null || raw === undefined) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Coerces client-sent start-of-month stock into { itemKey: { opening, received } }.
 * Keys are trimmed and lower-cased (the app's item keys: "wheat", "wheat-pmgkay");
 * blank keys and anything past MAX_ITEMS are dropped, figures default to 0.
 */
export function sanitizeStartEntries(raw: unknown): GoshwaraStartEntries {
  const entries: GoshwaraStartEntries = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return entries;
  for (const [rawKey, value] of Object.entries(raw as Record<string, unknown>)) {
    const key = rawKey.trim().toLowerCase().slice(0, 60);
    if (!key || Object.keys(entries).length >= MAX_ITEMS) continue;
    const v = (value && typeof value === "object" ? value : {}) as { opening?: unknown; received?: unknown };
    entries[key] = { opening: figure(v.opening), received: figure(v.received) };
  }
  return entries;
}
