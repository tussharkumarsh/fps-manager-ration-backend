/**
 * Another shop's distribution days, from the portal's public day-wise report
 * (POST Epos_Spring/fps/dateWiseTransDetails), which takes any FPS number.
 * Used by Reports → Shop Activity to show when each shop starts and stops
 * distributing in a month.
 */

export interface ShopActivityDay {
  /** YYYY-MM-DD */
  date: string;
  /** "HH:mm:ss" of the day's last transaction ("" when the portal gives none). */
  lastTime: string;
  /** Distinct ration cards served that day. */
  cards: number;
}

/** One shop's days for one allocation month, as stored. */
export interface ShopMonthActivity {
  shopFpsId: string;
  year: string;
  /** "1".."12" */
  month: string;
  days: ShopActivityDay[];
  fetchedAt: string;
}

/** "06-11-2026" → "2026-11-06"; anything else → "". */
function isoDate(value: unknown): string {
  const m = String(value ?? "").trim().match(/^(\d{2})-(\d{2})-(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

function timeOf(value: unknown): string {
  const m = String(value ?? "").trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?/);
  return m ? `${m[1]}:${m[2]}:${m[3] ?? "00"}` : "";
}

/**
 * The days of a day-wise report, oldest first. The portal answers a month
 * with no sales as { respcode: "500", respmsg: "No Data Found" }: that is an
 * empty month, not an error. Any other non-200 answer throws.
 */
export function parseDayActivity(body: unknown): ShopActivityDay[] {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = String(b.respcode ?? "");
  if (code && code !== "200") {
    if (/no data/i.test(String(b.respmsg ?? ""))) return [];
    throw new Error(`Portal answered ${code}: ${String(b.respmsg ?? "")}`.trim());
  }
  const list = Array.isArray(b.dateWiseList) ? (b.dateWiseList as Record<string, unknown>[]) : [];
  const byDate = new Map<string, ShopActivityDay>();
  for (const day of list) {
    const date = isoDate(day.transdate ?? day.offlinedate);
    if (!date) continue;
    const cards = Number(day.avilcards);
    const entry: ShopActivityDay = {
      date,
      lastTime: timeOf(day.transtime ?? day.offlinetime),
      cards: Number.isFinite(cards) ? cards : 0,
    };
    const prev = byDate.get(date);
    if (!prev) byDate.set(date, entry);
    else byDate.set(date, { date, cards: prev.cards + entry.cards, lastTime: entry.lastTime > prev.lastTime ? entry.lastTime : prev.lastTime });
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/** "11" / "011" → "11"; anything that isn't a month 1-12 → null. */
export function activityMonth(raw: unknown): string | null {
  const m = parseInt(String(raw ?? ""), 10);
  return m >= 1 && m <= 12 ? String(m) : null;
}

/** A 4-digit year from 2020 on, or null. */
export function activityYear(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  return /^\d{4}$/.test(s) && Number(s) >= 2020 ? s : null;
}
