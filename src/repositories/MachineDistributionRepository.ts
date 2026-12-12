import { supabase } from "../lib/supabase";
import type { MachineDistribution, MachineDistributionEntries } from "../types";

interface MachineDistributionRow {
  fps_id: string;
  year: string;
  month: string;
  entries: MachineDistributionEntries | null;
  updated_at: string | null;
}

function rowToRecord(row: MachineDistributionRow): MachineDistribution {
  return {
    fpsId: row.fps_id,
    year: row.year,
    month: row.month,
    entries: row.entries || {},
    updatedAt: row.updated_at || "",
  };
}

/** Hand-entered machine distribution summary, one row per FPS per month. */
export class MachineDistributionRepository {
  /** Every saved month for the shop, oldest first, so openings can be carried forward. */
  async listForFps(fpsId: string): Promise<MachineDistribution[]> {
    const { data, error } = await supabase
      .from("machine_distribution")
      .select("*")
      .eq("fps_id", fpsId.trim());
    if (error) throw new Error(`MachineDistributionRepository.listForFps: ${error.message}`);
    return ((data ?? []) as MachineDistributionRow[])
      .map(rowToRecord)
      .sort((a, b) => Number(a.year) - Number(b.year) || Number(a.month) - Number(b.month));
  }

  async upsert(fpsId: string, year: string, month: string, entries: MachineDistributionEntries): Promise<MachineDistribution> {
    const { data, error } = await supabase
      .from("machine_distribution")
      .upsert(
        {
          fps_id: fpsId.trim(),
          year: String(year).trim(),
          month: String(month).trim(),
          entries,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "fps_id,year,month" }
      )
      .select("*")
      .single();
    if (error) throw new Error(`MachineDistributionRepository.upsert: ${error.message}`);
    return rowToRecord(data as MachineDistributionRow);
  }
}
