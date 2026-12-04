import { InventoryRepository } from "../repositories/InventoryRepository";
import { TransactionRepository } from "../repositories/TransactionRepository";
import { GovStockRepository } from "../repositories/GovStockRepository";
import { ScmInventoryRepository } from "../repositories/ScmInventoryRepository";
import { GovApiClient } from "../clients/GovApiClient";
import { carryOverAllotment, withAllotment } from "../lib/schemeAllotment";
import { isBlankRegister } from "../lib/blankGuard";
import { monthStock, stockOverMonths, sumSales, type StockFigure } from "../lib/stockFigures";
import type { InventoryItem, InventoryLedgerEntry, GovStockRegisterEntry } from "../types";

export class InventoryService {
  private inventoryRepo = new InventoryRepository();
  private transactionRepo = new TransactionRepository();
  private govStockRepo = new GovStockRepository();
  private govApiClient = new GovApiClient();
  private scmRepo = new ScmInventoryRepository();

  /**
   * Ledger for a month, joined against live transaction totals: tx-linked
   * items (wheat/rice/sugar/jowar) always reflect actual synced
   * distribution rather than a stored snapshot, so the ledger can't drift
   * from real data.
   */
  async getMonthLedger(
    fpsId: string,
    year: string,
    month: string
  ): Promise<{ items: InventoryItem[]; ledger: InventoryLedgerEntry[] }> {
    const [items, ledgerRows, transactions] = await Promise.all([
      this.inventoryRepo.getItems(fpsId),
      this.inventoryRepo.getLedgerForMonth(fpsId, year, month),
      this.transactionRepo.getForMonth(fpsId, year, month),
    ]);

    const ledgerByItem = new Map(ledgerRows.map((l) => [l.itemId, l]));

    const ledger: InventoryLedgerEntry[] = items.map((item) => {
      const existing = ledgerByItem.get(item.id);
      if (item.txField) {
        const distributed = transactions.reduce((sum, t) => sum + (t[item.txField as "wheat" | "rice" | "sugar" | "jowar"] || 0), 0);
        const opening = existing?.opening ?? 0;
        const received = existing?.received ?? 0;
        return {
          fpsId,
          year,
          month,
          itemId: item.id,
          opening,
          received,
          distributed,
          closing: opening + received - distributed,
        };
      }
      return (
        existing ?? {
          fpsId,
          year,
          month,
          itemId: item.id,
          opening: 0,
          received: 0,
          distributed: 0,
          closing: 0,
        }
      );
    });

    return { items, ledger };
  }

  async setReceived(
    fpsId: string,
    year: string,
    month: string,
    itemId: string,
    received: number
  ): Promise<InventoryLedgerEntry> {
    const items = await this.inventoryRepo.getItems(fpsId);
    const item = items.find((i) => i.id === itemId);
    let distributed = 0;
    if (item?.txField) {
      const transactions = await this.transactionRepo.getForMonth(fpsId, year, month);
      distributed = transactions.reduce((sum, t) => sum + (t[item.txField as "wheat" | "rice" | "sugar" | "jowar"] || 0), 0);
    }
    return this.inventoryRepo.setReceived(fpsId, year, month, itemId, received, distributed);
  }

  async setManualDistributed(
    fpsId: string,
    year: string,
    month: string,
    itemId: string,
    distributed: number
  ): Promise<InventoryLedgerEntry> {
    return this.inventoryRepo.setManualDistributed(fpsId, year, month, itemId, distributed);
  }

  /** A dealer's stock per commodity for one ration month, from saved data only (see stockFigures). */
  async getMonthStock(fpsId: string, year: string, month: string): Promise<StockFigure[]> {
    const [register, scm, sales] = await Promise.all([
      this.govStockRepo.getForMonth(fpsId, year, month),
      this.scmRepo.getSummaryForMonth(fpsId, year, month),
      this.transactionRepo.getForMonth(fpsId, year, month),
    ]);
    return monthStock(register, scm, sumSales(sales));
  }

  /** The same over every month with saved stock or sales. */
  async getAllMonthsStock(fpsId: string): Promise<StockFigure[]> {
    const [register, scm, sales] = await Promise.all([
      this.govStockRepo.getAll(fpsId),
      this.scmRepo.getAllSummaries(fpsId),
      this.transactionRepo.getAll(fpsId),
    ]);
    const keyOf = (r: { year: string; month: string }) => Number(r.year) * 12 + Number(r.month);
    const months = Array.from(new Set([...register, ...scm, ...sales].map(keyOf))).sort((a, b) => a - b);
    return stockOverMonths(
      months.map((m) =>
        monthStock(register.filter((r) => keyOf(r) === m), scm.filter((r) => keyOf(r) === m), sumSales(sales.filter((r) => keyOf(r) === m)))
      )
    );
  }

  async clearAll(fpsId: string): Promise<void> {
    await this.inventoryRepo.clearAll(fpsId);
    await this.govStockRepo.clearAll(fpsId);
  }

  /** Reference-only snapshot from the government's own stock register — never overwrites the local ledger. */
  async getGovStockRegister(fpsId: string, year: string, month: string): Promise<GovStockRegisterEntry[]> {
    return this.govStockRepo.getForMonth(fpsId, year, month);
  }

  async syncGovStockRegister(
    fpsId: string,
    distCode: string,
    year: string,
    month: string
  ): Promise<GovStockRegisterEntry[]> {
    const entries = await this.govApiClient.fetchStockRegister(distCode, fpsId, month, year);
    const stored = await this.govStockRepo.getForMonth(fpsId, year, month);
    // An empty register (a month folded into another allocation, or a portal
    // hiccup), or one without a single figure, must never wipe what's already stored.
    if (entries.length === 0 || (stored.length > 0 && isBlankRegister(entries))) return stored;

    // The register reports allotment as 0; take it from the allotment report
    // instead. Best effort — if it can't be fetched, keep the stored figures.
    let allotment: Record<string, number> | null = null;
    let byScheme: Record<string, Record<string, number>> = {};
    try {
      const shop = await this.govApiClient.fetchSchemeAllotment(distCode, fpsId, month, year);
      allotment = shop?.qty ?? null;
      byScheme = shop?.byScheme ?? {};
    } catch (err) {
      console.error("Scheme-wise allotment fetch failed", { err, fpsId, year, month });
    }
    const withAllot = allotment ? withAllotment(entries, allotment, byScheme) : carryOverAllotment(entries, stored);
    return this.govStockRepo.replaceForMonth(fpsId, year, month, withAllot);
  }
}
