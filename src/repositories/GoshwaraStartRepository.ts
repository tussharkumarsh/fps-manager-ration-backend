import { supabase } from "../lib/supabase";
import type { GoshwaraStartEntries, GoshwaraStartStock } from "../types";

interface GoshwaraStartRow {
  fps_id: string;
  year: string;
  month: string;
  entries: GoshwaraStartEntries | null;
  updated_at: string | null;
}

function rowToStart(row: GoshwaraStartRow): GoshwaraStartStock {
  return {
    fpsId: row.fps_id,
    year: row.year,
    month: row.month,
    entries: row.entries || {},
    updatedAt: row.updated_at || "",
  };
}

/** The daily goshwara's saved start-of-month stock, one row per shop per month. */
export class GoshwaraStartRepository {
  async get(fpsId: string, year: string, month: string): Promise<GoshwaraStartStock | null> {
    const { data, error } = await supabase
      .from("goshwara_start_stock")
      .select("*")
      .eq("fps_id", fpsId.trim())
      .eq("year", year)
      .eq("month", month)
      .maybeSingle();
    if (error) throw new Error(`GoshwaraStartRepository.get: ${error.message}`);
    return data ? rowToStart(data as GoshwaraStartRow) : null;
  }

  async upsert(fpsId: string, year: string, month: string, entries: GoshwaraStartEntries): Promise<GoshwaraStartStock> {
    const { data, error } = await supabase
      .from("goshwara_start_stock")
      .upsert(
        { fps_id: fpsId.trim(), year, month, entries, updated_at: new Date().toISOString() },
        { onConflict: "fps_id,year,month" }
      )
      .select("*")
      .single();
    if (error) throw new Error(`GoshwaraStartRepository.upsert: ${error.message}`);
    return rowToStart(data as GoshwaraStartRow);
  }

  async remove(fpsId: string, year: string, month: string): Promise<void> {
    const { error } = await supabase
      .from("goshwara_start_stock")
      .delete()
      .eq("fps_id", fpsId.trim())
      .eq("year", year)
      .eq("month", month);
    if (error) throw new Error(`GoshwaraStartRepository.remove: ${error.message}`);
  }
}
