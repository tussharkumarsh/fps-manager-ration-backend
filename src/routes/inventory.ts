import { Router } from "express";
import { asyncRoute } from "../middleware/errors";
import { InventoryService } from "../services/InventoryService";
import { AuthService } from "../services/AuthService";
import { ScmInventoryRepository } from "../repositories/ScmInventoryRepository";
import { ledgerWithStock, sumStock } from "../lib/stockFigures";

const router = Router();
const inventoryService = new InventoryService();
const authService = new AuthService();
const scmRepo = new ScmInventoryRepository();

/**
 * Every dealer's inventory ledger for a given month, tagged with which
 * dealer each row belongs to — the admin "collective view" across all FPS
 * accounts. Stock is the saved government register's, or the saved SCM
 * allotment where a month has no register yet (never a live portal call);
 * `dealers` says when each one's SCM allotment was last saved.
 */
router.get("/all-dealers", asyncRoute(async (req, res) => {
  const year = String(req.query.year || "");
  const month = String(req.query.month || "");
  if (!year || !month) {
    res.status(400).json({ error: "year and month are required" });
    return;
  }
  const users = await authService.listUsers();
  const dealers = users.filter((u) => u.role === "dealer");
  const results = await Promise.all(
    dealers.map(async (d) => {
      const [{ items, ledger }, stock, scmSyncedAt] = await Promise.all([
        inventoryService.getMonthLedger(d.fpsId, year, month),
        inventoryService.getMonthStock(d.fpsId, year, month),
        scmRepo.lastAllotmentSync(d.fpsId, year, month),
      ]);
      const itemsById = new Map(items.map((i) => [i.id, i]));
      const rows = ledgerWithStock(items, ledger, stock).map((entry) => ({
        ...entry,
        dealerName: d.displayName,
        itemName: itemsById.get(entry.itemId)?.name ?? entry.itemId,
        unit: itemsById.get(entry.itemId)?.unit ?? "",
      }));
      return { rows, dealer: { fpsId: d.fpsId, dealerName: d.displayName, active: d.active, scmSyncedAt } };
    })
  );
  res.json({ success: true, rows: results.flatMap((r) => r.rows), dealers: results.map((r) => r.dealer) });
}));

/**
 * Stock per commodity (wheat, rice, sugar, jowar, saree) for a ration month,
 * or over all of them with month=ALL; of one dealer (fpsId), or of every
 * dealer together without it.
 */
router.get("/stock", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  const year = String(req.query.year || "");
  const month = String(req.query.month || "");
  if (!month || (month !== "ALL" && !year)) {
    res.status(400).json({ error: "year and month (or month=ALL) are required" });
    return;
  }
  const ids = fpsId ? [fpsId] : (await authService.listUsers()).filter((u) => u.role === "dealer").map((u) => u.fpsId);
  const perDealer = await Promise.all(
    ids.map((id) => (month === "ALL" ? inventoryService.getAllMonthsStock(id) : inventoryService.getMonthStock(id, year, month)))
  );
  res.json({ success: true, stock: perDealer.length === 1 ? perDealer[0] : perDealer.length > 0 ? sumStock(perDealer) : [] });
}));

router.get("/", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  const year = String(req.query.year || "");
  const month = String(req.query.month || "");
  if (!fpsId || !year || !month) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  const { items, ledger } = await inventoryService.getMonthLedger(fpsId, year, month);
  res.json({ success: true, items, ledger });
}));

router.post("/ledger", asyncRoute(async (req, res) => {
  const { fpsId, year, month, itemId, received, distributed } = req.body ?? {};
  if (!fpsId || !year || !month || !itemId) {
    res.status(400).json({ error: "fpsId, year, month and itemId are required" });
    return;
  }
  let entry;
  if (received !== undefined) {
    entry = await inventoryService.setReceived(fpsId, year, month, itemId, Number(received) || 0);
  } else if (distributed !== undefined) {
    entry = await inventoryService.setManualDistributed(fpsId, year, month, itemId, Number(distributed) || 0);
  } else {
    res.status(400).json({ error: "received or distributed is required" });
    return;
  }
  res.json({ success: true, entry });
}));

/** Reference-only snapshot from the government's own stock register — read from local storage, never live. */
router.get("/gov-stock", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  const year = String(req.query.year || "");
  const month = String(req.query.month || "");
  if (!fpsId || !year || !month) {
    res.status(400).json({ error: "fpsId, year and month are required" });
    return;
  }
  const entries = await inventoryService.getGovStockRegister(fpsId, year, month);
  res.json({ success: true, entries });
}));

/** Fetches the latest stock register from the government portal and stores it as a reference snapshot. */
router.post("/gov-stock/sync", asyncRoute(async (req, res) => {
  const { fpsId, distCode, year, month } = req.body ?? {};
  if (!fpsId || !distCode || !year || !month) {
    res.status(400).json({ error: "fpsId, distCode, year and month are required" });
    return;
  }
  const entries = await inventoryService.syncGovStockRegister(fpsId, distCode, year, month);
  res.json({ success: true, entries });
}));

/** Deletes every inventory item and ledger entry for a dealer. */
router.delete("/", asyncRoute(async (req, res) => {
  const fpsId = String(req.query.fpsId || "");
  if (!fpsId) {
    res.status(400).json({ error: "fpsId is required" });
    return;
  }
  await inventoryService.clearAll(fpsId);
  res.json({ success: true });
}));

export default router;
