import { supabase, fetchAllRows } from "../lib/supabase";
import { rowKey } from "../lib/ids";
import type { StoredTransaction, Transaction } from "../types";

interface TransactionRow {
  row_key: string;
  fps_id: string;
  year: string;
  month: string;
  sl_no: number;
  src_no: string;
  scheme: string;
  avail_type: string;
  receipt_no: string;
  date: string;
  wheat: number;
  rice: number;
  sugar: number;
  saree: number;
  jowar: number;
  amount: number;
  portability: string;
  auth_trans_time: string | null;
  extra_items: Record<string, number> | null;
  fetched_at: string;
  source: string;
}

function rowToTxn(row: TransactionRow): StoredTransaction {
  return {
    id: row.receipt_no,
    fpsId: row.fps_id,
    year: row.year,
    month: row.month,
    slNo: row.sl_no,
    srcNo: row.src_no,
    scheme: (row.scheme as Transaction["scheme"]) || "PHH",
    availType: (row.avail_type as Transaction["availType"]) || "Authenticated",
    receiptNo: row.receipt_no,
    date: row.date,
    wheat: row.wheat,
    rice: row.rice,
    sugar: row.sugar,
    saree: row.saree,
    jowar: row.jowar,
    amount: row.amount,
    portability: row.portability,
    authTransTime: row.auth_trans_time || undefined,
    extraItems: row.extra_items || {},
    fetchedAt: row.fetched_at,
    source: (row.source as StoredTransaction["source"]) || "api",
  };
}

function txnToRow(
  fpsId: string,
  year: string,
  month: string,
  t: Transaction,
  fetchedAt: string,
  source: "api" | "manual"
): TransactionRow {
  return {
    row_key: rowKey(fpsId, year, month, t.receiptNo),
    fps_id: fpsId,
    year,
    month,
    sl_no: t.slNo,
    src_no: t.srcNo,
    scheme: t.scheme,
    avail_type: t.availType,
    receipt_no: t.receiptNo,
    date: t.date,
    wheat: t.wheat,
    rice: t.rice,
    sugar: t.sugar,
    saree: t.saree,
    jowar: t.jowar,
    amount: t.amount,
    portability: t.portability,
    auth_trans_time: t.authTransTime || null,
    extra_items: t.extraItems || {},
    fetched_at: fetchedAt,
    source,
  };
}

export class TransactionRepository {
  async getForMonth(fpsId: string, year: string, month: string): Promise<StoredTransaction[]> {
    const rows = await fetchAllRows<TransactionRow>((from, to) =>
      supabase
        .from("transactions")
        .select("*")
        .eq("fps_id", fpsId.trim())
        .eq("year", String(year).trim())
        .eq("month", String(month).trim())
        .order("sl_no")
        .order("row_key")
        .range(from, to)
    );
    return rows.map(rowToTxn);
  }

  /** Allocation month and date of every stored record in the given years — enough to tell which months an allocation was distributed through. */
  async allocationRecords(fpsId: string, years: string[]): Promise<{ year: string; month: string; date: string }[]> {
    const rows = await fetchAllRows<{ year: string; month: string; date: string | null }>((from, to) =>
      supabase
        .from("transactions")
        .select("year, month, date")
        .eq("fps_id", fpsId.trim())
        .in("year", years.map((y) => String(y).trim()))
        .order("row_key")
        .range(from, to)
    );
    return rows.map((r) => ({ year: r.year, month: r.month, date: r.date || "" }));
  }

  async getAll(fpsId: string): Promise<StoredTransaction[]> {
    const rows = await fetchAllRows<TransactionRow>((from, to) =>
      supabase.from("transactions").select("*").eq("fps_id", fpsId.trim()).order("date").order("row_key").range(from, to)
    );
    return rows.map(rowToTxn);
  }

  async upsertMany(
    fpsId: string,
    year: string,
    month: string,
    txns: Transaction[],
    source: "api" | "manual" = "api"
  ): Promise<number> {
    if (txns.length === 0) return 0;
    const fetchedAt = new Date().toISOString();
    const rows = txns.map((t) => txnToRow(fpsId, year, month, t, fetchedAt, source));
    const { error } = await supabase.from("transactions").upsert(rows, { onConflict: "row_key" });
    if (error) throw new Error(`TransactionRepository.upsertMany: ${error.message}`);
    return rows.length;
  }

  async clearAll(fpsId: string): Promise<void> {
    const { error } = await supabase.from("transactions").delete().eq("fps_id", fpsId.trim());
    if (error) throw new Error(`TransactionRepository.clearAll: ${error.message}`);
  }
}
