import { supabase } from "../lib/supabase";
import type { ShopActivityDay, ShopMonthActivity } from "../lib/shopActivity";

interface ShopActivityRow {
  shop_fps_id: string;
  year: string;
  month: string;
  days: ShopActivityDay[] | null;
  fetched_at: string | null;
}

function rowToRecord(row: ShopActivityRow): ShopMonthActivity {
  return {
    shopFpsId: row.shop_fps_id,
    year: row.year,
    month: row.month,
    days: Array.isArray(row.days) ? row.days : [],
    fetchedAt: row.fetched_at || "",
  };
}

/**
 * Shops' day-wise activity from the portal's public report, one row per shop
 * per allocation month. Public data, shared by every dealer (like the FPS
 * directory).
 */
export class ShopActivityRepository {
  async listByIds(ids: string[]): Promise<ShopMonthActivity[]> {
    if (ids.length === 0) return [];
    const { data, error } = await supabase.from("shop_month_activity").select("*").in("shop_fps_id", ids);
    if (error) throw new Error(`ShopActivityRepository.listByIds: ${error.message}`);
    return ((data as ShopActivityRow[]) || []).map(rowToRecord);
  }

  async upsert(shopFpsId: string, year: string, month: string, days: ShopActivityDay[]): Promise<ShopMonthActivity> {
    const { data, error } = await supabase
      .from("shop_month_activity")
      .upsert(
        { shop_fps_id: shopFpsId, year, month, days, fetched_at: new Date().toISOString() },
        { onConflict: "shop_fps_id,year,month" }
      )
      .select("*")
      .single();
    if (error) throw new Error(`ShopActivityRepository.upsert: ${error.message}`);
    return rowToRecord(data as ShopActivityRow);
  }
}
