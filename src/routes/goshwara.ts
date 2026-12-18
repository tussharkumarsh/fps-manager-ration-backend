import { Router } from "express";
import { asyncRoute } from "../middleware/errors";
import { ManualGoshwaraRepository } from "../repositories/ManualGoshwaraRepository";
import type { ManualGoshwaraEntries } from "../types";
import { GoshwaraStartRepository } from "../repositories/GoshwaraStartRepository";
import { sanitizeStartEntries } from "../lib/goshwaraStart";
import { normalizeMonth } from "../lib/machineDistribution";

const router = Router();
const repo = new ManualGoshwaraRepository();
const startRepo = new GoshwaraStartRepository();

/** Coerces client-sent entries into { key: { phh, aay } } with finite numbers only. */
function sanitizeEntries(raw: unknown): ManualGoshwaraEntries {
  const entries: ManualGoshwaraEntries = {};
  if (!raw || typeof raw !== "object") return entries;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const v = (value ?? {}) as { phh?: unknown; aay?: unknown };
    const phh = Number(v.phh);
    const aay = Number(v.aay);
    entries[key] = { phh: Number.isFinite(phh) ? phh : 0, aay: Number.isFinite(aay) ? aay : 0 };
  }
  return entries;
}

router.get("/manual", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  const year = String(req.query.year || "");
  const month = String(req.query.month || "");
  if (!fpsId || !year || !month) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  const goshwara = await repo.get(fpsId, year, month);
  res.json({ success: true, goshwara });
}));

router.put("/manual", asyncRoute(async (req, res) => {
  const { fpsId, year, month, entries } = req.body ?? {};
  if (!fpsId || !year || !month) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  const goshwara = await repo.upsert(fpsId, year, month, sanitizeEntries(entries));
  res.json({ success: true, goshwara });
}));

/** fpsId, a 4-digit year and a month 1–12 from the query or body; null when any is missing. */
function startKey(src: Record<string, unknown> | undefined): { fpsId: string; year: string; month: string } | null {
  const fpsId = String(src?.fpsId ?? "").trim();
  const year = String(src?.year ?? "").trim();
  const month = normalizeMonth(src?.month);
  return fpsId && /^\d{4}$/.test(year) && month ? { fpsId, year, month } : null;
}

/** Daily goshwara: the month's saved start stock (opening and received per item), or null. */
router.get("/start", asyncRoute(async (req, res) => {
  const key = startKey(req.query as Record<string, unknown>);
  if (!key) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  res.json({ success: true, start: await startRepo.get(key.fpsId, key.year, key.month) });
}));

router.put("/start", asyncRoute(async (req, res) => {
  const key = startKey(req.body);
  if (!key) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  const start = await startRepo.upsert(key.fpsId, key.year, key.month, sanitizeStartEntries(req.body?.entries));
  res.json({ success: true, start });
}));

/** Drops the saved figures: the goshwara goes back to the government register. */
router.delete("/start", asyncRoute(async (req, res) => {
  const key = startKey(req.query as Record<string, unknown>);
  if (!key) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  await startRepo.remove(key.fpsId, key.year, key.month);
  res.json({ success: true });
}));

export default router;
