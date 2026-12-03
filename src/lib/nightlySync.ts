import { timingSafeEqual } from "crypto";
import { currentIstYearMonth, previousMonth } from "./ids";

/**
 * The ration months a nightly sync fetches: the current month in India
 * time, plus the previous one during the first five days of a month (a
 * month's allocation is still being distributed then).
 */
export function monthsToSync(now: Date = new Date()): { year: string; month: string }[] {
  const current = currentIstYearMonth(now);
  const day = parseInt(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", day: "numeric" }).format(now),
    10
  );
  return day <= 5 ? [current, previousMonth(current.year, current.month)] : [current];
}

/** How many months before the current one the nightly stock check goes back. */
const HISTORY_MONTHS = 11;
/** A month checked successfully within this long is done for the night. */
const CHECKED_RECENTLY_MS = 12 * 3600_000;
/** An unfinished run younger than this may still be working (a function lives 60 s). */
const STILL_RUNNING_MS = 90_000;

/** The months before the current one (India time) whose saved stock is re-checked, newest first. */
export function historyMonths(now: Date = new Date(), count = HISTORY_MONTHS): { year: string; month: string }[] {
  const out: { year: string; month: string }[] = [];
  let m = currentIstYearMonth(now);
  for (let i = 0; i < count; i++) {
    m = previousMonth(m.year, m.month);
    out.push(m);
  }
  return out;
}

export interface PastRun {
  year: string;
  month: string;
  startedAt: string;
  ok: boolean | null;
}

/**
 * The past months still to check tonight, longest unchecked first (never
 * checked before all). `recompute` asks for the stock summary to be rebuilt
 * even if the portal's figures match what is saved: the month's last run
 * did not finish cleanly, so it may have saved figures without that step.
 */
export function historyToCheck(
  months: { year: string; month: string }[],
  runs: PastRun[],
  now: Date = new Date()
): { year: string; month: string; recompute: boolean }[] {
  const last = new Map<string, PastRun>();
  for (const r of runs) {
    const key = `${r.year}-${r.month}`;
    const prev = last.get(key);
    if (!prev || Date.parse(r.startedAt) > Date.parse(prev.startedAt)) last.set(key, r);
  }
  return months
    .map((m) => ({ ...m, run: last.get(`${m.year}-${m.month}`) }))
    .filter(({ run }) => !(run?.ok && now.getTime() - Date.parse(run.startedAt) < CHECKED_RECENTLY_MS))
    .sort((a, b) => (a.run ? Date.parse(a.run.startedAt) : 0) - (b.run ? Date.parse(b.run.startedAt) : 0))
    .map(({ year, month, run }) => ({ year, month, recompute: !!run && !run.ok }));
}

/** Whether one of these runs may still be going: two stock syncs of one dealer must not overlap. */
export function isStillRunning(runs: { startedAt: string; finishedAt: string | null }[], now: Date = new Date()): boolean {
  return runs.some((r) => !r.finishedAt && now.getTime() - Date.parse(r.startedAt) < STILL_RUNNING_MS);
}

/** True when the request carries "Bearer <secret>" for a configured, non-empty secret. */
export function isCronAuthorized(header: string | undefined, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Active dealer accounts that can be synced (admin accounts are not shops). */
export function dealersToSync<U extends { fpsId: string; distCode: string; role: string; active: boolean }>(
  users: U[]
): U[] {
  return users.filter((u) => u.role === "dealer" && u.active && u.fpsId.trim() && u.distCode.trim());
}

/**
 * Where /cron/nightly sends its per-dealer requests: the project's
 * production domain (Vercel sets VERCEL_PROJECT_PRODUCTION_URL), because
 * per-deployment URLs sit behind Vercel Authentication and would refuse
 * them. Falls back to the request's own host (e.g. local runs).
 */
export function fanOutBase(env: { VERCEL_PROJECT_PRODUCTION_URL?: string }, host: string | undefined): string {
  return `https://${env.VERCEL_PROJECT_PRODUCTION_URL || host || ""}`;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs a nightly job, and once more after `delayMs` if it fails: the ePOS
 * portal drops connections now and then (more so when several dealers sync
 * at once), and nobody is waiting on a nightly job.
 */
export async function retryOnce<T>(job: () => Promise<T>, delayMs: number, wait = sleep): Promise<T> {
  try {
    return await job();
  } catch {
    await wait(delayMs);
    return job();
  }
}
