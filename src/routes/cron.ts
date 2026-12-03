import { Router, type Request, type Response } from "express";
import { AuthService } from "../services/AuthService";
import { SyncService } from "../services/SyncService";
import { ScmInventoryService } from "../services/ScmInventoryService";
import { SyncRunRepository } from "../repositories/SyncRunRepository";
import { currentIstYearMonth } from "../lib/ids";
import {
  dealersToSync, fanOutBase, historyMonths, historyToCheck, isCronAuthorized, isStillRunning, monthsToSync, retryOnce, sleep,
} from "../lib/nightlySync";

/**
 * Nightly auto-sync, triggered by Vercel Cron (vercel.json, 23:00 IST).
 * Vercel calls with "Authorization: Bearer $CRON_SECRET". /cron/nightly
 * fans out one request per dealer and job to /cron/dealer, so every job
 * runs in its own function invocation with its own time limit, however
 * many dealers there are. Every job is recorded in sync_runs.
 *
 * /cron/history runs a few times later in the night and re-checks the past
 * months' saved SCM stock against the portal, as many months per dealer as
 * fit in one invocation; the next run carries on with the rest.
 */
const router = Router();
const authService = new AuthService();
const syncService = new SyncService();
const scmService = new ScmInventoryService();
const runs = new SyncRunRepository();

function authorized(req: Request, res: Response): boolean {
  if (isCronAuthorized(req.header("authorization"), process.env.CRON_SECRET)) return true;
  res.status(401).json({ error: "Unauthorized" });
  return false;
}

/** Calls each path (one function invocation apiece) and counts those that failed or were not done in time. */
async function fanOut(req: Request, paths: string[]): Promise<number> {
  const base = fanOutBase(process.env, req.header("host"));
  // Wait (within this invocation's own limit) only to report; each job
  // keeps running in its own invocation even if this one stops waiting.
  const results = await Promise.allSettled(
    paths.map(async (path) => {
      const r = await fetch(`${base}${path}`, {
        headers: { authorization: req.header("authorization") ?? "" },
        signal: AbortSignal.timeout(50_000),
      });
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    })
  );
  return results.filter((r) => r.status === "rejected").length;
}

async function activeDealer(fpsId: string) {
  const profile = await authService.getProfile(fpsId).catch(() => null);
  return profile ? dealersToSync([profile])[0] : undefined;
}

type AllotmentSync = Awaited<ReturnType<ScmInventoryService["syncAllotment"]>>;
const scmDetail = (r: AllotmentSync) =>
  r.portalEmpty
    ? "no data on the portal; saved data kept"
    : `${r.allotmentRows} allotment row(s), ${r.changed} changed${r.warnings.length ? `; ${r.warnings.length} skipped` : ""}`;

router.get("/nightly", async (req, res) => {
  if (!authorized(req, res)) return;
  try {
    const dealers = dealersToSync(await authService.listUsers());
    const months = monthsToSync();
    const current = currentIstYearMonth();
    const jobs = dealers.flatMap((d) => [
      ...months.map((m) => ({ fpsId: d.fpsId, job: "transactions", ...m })),
      { fpsId: d.fpsId, job: "scm", ...current },
    ]);
    const failed = await fanOut(
      req,
      jobs.map((j) => `/cron/dealer?fpsId=${encodeURIComponent(j.fpsId)}&job=${j.job}&year=${j.year}&month=${j.month}`)
    );
    res.json({ success: true, dealers: dealers.length, jobs: jobs.length, failedOrStillRunning: failed });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
  }
});

router.get("/dealer", async (req, res) => {
  if (!authorized(req, res)) return;
  const fpsId = String(req.query.fpsId || "");
  const job = String(req.query.job || "");
  const year = String(req.query.year || "");
  const month = String(req.query.month || "");
  if (!fpsId || !["transactions", "scm"].includes(job) || !/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month)) {
    res.status(400).json({ error: "fpsId, job (transactions|scm), year and month are required" });
    return;
  }
  const dealer = await activeDealer(fpsId);
  if (!dealer) {
    res.status(404).json({ error: "No active dealer with that FPS" });
    return;
  }

  const runId = await runs.start(fpsId, job, year, month);
  try {
    let detail: string;
    if (job === "transactions") {
      // Spread the dealers' ePOS requests out, and give the portal a second
      // chance (inside the 60 s limit: ~10 s + ~20 s + 15 s + ~20 s at worst
      // only when the first attempt runs long, which a failure seldom does).
      await sleep(Math.random() * 10_000);
      const r = await retryOnce(() => syncService.getMonthData(dealer.distCode, fpsId, year, month, false, true), 15_000);
      detail = `${r.transactions.length} record(s)`;
    } else {
      const r = await retryOnce(() => scmService.syncAllotment(fpsId, year, month, dealer.distCode), 10_000);
      detail = scmDetail(r);
    }
    await runs.finish(runId, true, detail);
    res.json({ success: true, detail });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await runs.finish(runId, false, message).catch(() => undefined);
    res.status(500).json({ error: message });
  }
});

router.get("/history", async (req, res) => {
  if (!authorized(req, res)) return;
  try {
    const dealers = dealersToSync(await authService.listUsers());
    const failed = await fanOut(req, dealers.map((d) => `/cron/history/dealer?fpsId=${encodeURIComponent(d.fpsId)}`));
    res.json({ success: true, dealers: dealers.length, failedOrStillRunning: failed });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
  }
});

/** No new month is started after this long: one takes 5-20 s of the 60 s a function has. */
const HISTORY_START_LIMIT_MS = 30_000;

router.get("/history/dealer", async (req, res) => {
  if (!authorized(req, res)) return;
  const startedAt = Date.now();
  const fpsId = String(req.query.fpsId || "");
  const dealer = fpsId ? await activeDealer(fpsId) : undefined;
  if (!dealer) {
    res.status(404).json({ error: "No active dealer with that FPS" });
    return;
  }
  try {
    const past = await runs.recentOf(fpsId, ["scm", "scm-history"]);
    if (isStillRunning(past)) {
      res.json({ success: true, skipped: "another stock sync is still running", checked: [], left: null });
      return;
    }
    const todo = historyToCheck(historyMonths(), past.filter((r) => r.job === "scm-history"));
    const checked: { year: string; month: string; ok: boolean; detail: string }[] = [];
    // One month at a time: a changed month rebuilds the summary of every
    // month after it, so two must never run together.
    for (const { year, month, recompute } of todo) {
      if (Date.now() - startedAt > HISTORY_START_LIMIT_MS) break;
      const runId = await runs.start(fpsId, "scm-history", year, month);
      let ok = false;
      let detail: string;
      try {
        detail = scmDetail(await scmService.syncAllotment(fpsId, year, month, dealer.distCode, !recompute));
        ok = true;
      } catch (error) {
        detail = error instanceof Error ? error.message : "Unknown error";
      }
      await runs.finish(runId, ok, detail).catch(() => undefined);
      checked.push({ year, month, ok, detail });
    }
    res.json({ success: true, checked, left: todo.length - checked.length });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
  }
});

export default router;
