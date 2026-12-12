import { Router } from "express";
import { asyncRoute } from "../middleware/errors";
import { MachineDistributionRepository } from "../repositories/MachineDistributionRepository";
import { normalizeMonth, sanitizeMachineEntries } from "../lib/machineDistribution";

const router = Router();
const repo = new MachineDistributionRepository();

/** Every saved month for the shop: the client carries closings forward as openings. */
router.get("/", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  if (!fpsId) {
    res.status(400).json({ error: "fpsId is required" });
    return;
  }
  const records = await repo.listForFps(fpsId);
  res.json({ success: true, records });
}));

router.put("/", asyncRoute(async (req, res) => {
  const { fpsId, year, entries } = req.body ?? {};
  const month = normalizeMonth(req.body?.month);
  if (!fpsId || !/^\d{4}$/.test(String(year ?? "").trim()) || !month) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  const record = await repo.upsert(fpsId, String(year).trim(), month, sanitizeMachineEntries(entries));
  res.json({ success: true, record });
}));

export default router;
