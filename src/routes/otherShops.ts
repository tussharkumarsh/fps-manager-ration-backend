import { Router } from "express";
import { asyncRoute } from "../middleware/errors";
import { OtherShopRepository } from "../repositories/OtherShopRepository";
import { isValidShopFpsId, sanitizeShopDetails } from "../lib/otherShop";
import { FpsDirectoryRepository } from "../repositories/FpsDirectoryRepository";
import { GovApiClient } from "../clients/GovApiClient";
import { isValidOfficeCode } from "../lib/fpsDirectory";
import { ShopProfileRepository } from "../repositories/ShopProfileRepository";
import { sanitizeProfile, type ShopProfile } from "../lib/shopProfile";
import { ShopActivityRepository } from "../repositories/ShopActivityRepository";
import { activityMonth, activityYear } from "../lib/shopActivity";

const router = Router();
const profileRepo = new ShopProfileRepository();
const repo = new OtherShopRepository();
const directoryRepo = new FpsDirectoryRepository();
const govApi = new GovApiClient();
const activityRepo = new ShopActivityRepository();

/** The distinct valid FPS numbers of an `ids=a,b,c` query; null when more than 500 were sent. */
function parseShopIds(raw: unknown): string[] | null {
  const ids = String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => isValidShopFpsId(s));
  return ids.length > 500 ? null : Array.from(new Set(ids));
}

/** Portal directory entries for the given FPS numbers (?ids=a,b,c). */
router.get("/directory", asyncRoute(async (req, res) => {
  const ids = parseShopIds(req.query.ids);
  if (!ids) {
    res.status(400).json({ error: "Too many ids" });
    return;
  }
  res.json({ success: true, entries: await directoryRepo.listByIds(ids) });
}));

/** Fetches one AFSO office's shop list from the portal and stores it (a live portal call). */
router.post("/directory/sync", async (req, res) => {
  const { officeCode } = req.body ?? {};
  if (!isValidOfficeCode(officeCode)) {
    res.status(400).json({ error: "A 7-digit officeCode is required" });
    return;
  }
  try {
    const entries = await govApi.fetchAfsoOwners(officeCode.trim());
    await directoryRepo.upsertMany(entries);
    res.json({ success: true, officeCode: officeCode.trim(), count: entries.length });
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : "Unknown error" });
  }
});

/** Stored day-wise activity, every saved month, for the given FPS numbers (?ids=a,b,c). */
router.get("/activity", asyncRoute(async (req, res) => {
  const ids = parseShopIds(req.query.ids);
  if (!ids) {
    res.status(400).json({ error: "Too many ids" });
    return;
  }
  res.json({ success: true, records: await activityRepo.listByIds(ids) });
}));

/** Fetches one shop's day-wise activity for one allocation month from the portal and stores it. */
router.post("/activity/sync", async (req, res) => {
  const { shopFpsId } = req.body ?? {};
  const year = activityYear(req.body?.year);
  const month = activityMonth(req.body?.month);
  if (!isValidShopFpsId(shopFpsId) || !year || !month) {
    res.status(400).json({ error: "A numeric shopFpsId, year and month are required" });
    return;
  }
  try {
    const days = await govApi.fetchDayActivity(shopFpsId.trim(), month, year);
    const record = await activityRepo.upsert(shopFpsId.trim(), year, month, days);
    res.json({ success: true, record });
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : "Unknown error" });
  }
});

/** This dealer's stored shop-report profiles for the given FPS numbers (?fpsId=…&ids=a,b,c). */
router.get("/profiles", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  if (!fpsId) {
    res.status(400).json({ error: "fpsId is required" });
    return;
  }
  const ids = parseShopIds(req.query.ids);
  if (!ids) {
    res.status(400).json({ error: "Too many ids" });
    return;
  }
  res.json({ success: true, profiles: await profileRepo.listByIds(fpsId, ids) });
}));

/** Saves shop-report profiles (the caller keeps only shops related to the dealer). */
router.post("/profiles", asyncRoute(async (req, res) => {
  const raw = req.body?.profiles;
  const fpsId = String(req.body?.fpsId || "");
  if (!fpsId || !Array.isArray(raw) || raw.length > 500) {
    res.status(400).json({ error: "fpsId and profiles[] (at most 500) are required" });
    return;
  }
  const profiles = raw.map(sanitizeProfile).filter((p): p is ShopProfile => p !== null);
  const result = await profileRepo.saveNewer(fpsId, profiles);
  res.json({ success: true, ...result, rejected: raw.length - profiles.length });
}));

router.get("/", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  if (!fpsId) {
    res.status(400).json({ error: "fpsId is required" });
    return;
  }
  res.json({ success: true, shops: await repo.list(fpsId) });
}));

router.put("/", asyncRoute(async (req, res) => {
  const { fpsId, shopFpsId, details } = req.body ?? {};
  if (!fpsId || !isValidShopFpsId(shopFpsId)) {
    res.status(400).json({ error: "fpsId and a numeric shopFpsId are required" });
    return;
  }
  if (shopFpsId.trim() === String(fpsId).trim()) {
    res.status(400).json({ error: "shopFpsId must be another shop, not your own" });
    return;
  }
  const shop = await repo.upsert(String(fpsId), shopFpsId, sanitizeShopDetails(details));
  res.json({ success: true, shop });
}));

router.delete("/", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  const shopFpsId = String(req.query.shopFpsId || "");
  if (!fpsId || !isValidShopFpsId(shopFpsId)) {
    res.status(400).json({ error: "fpsId and a numeric shopFpsId are required" });
    return;
  }
  await repo.delete(fpsId, shopFpsId);
  res.json({ success: true });
}));

export default router;
