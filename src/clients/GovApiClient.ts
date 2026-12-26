import { portalFetch } from "../lib/portalFetch";
import { parseStockRegisterJson } from "../lib/stockRegisterParser";
import { parseSchemeAllotment, type ShopSchemeAllotment } from "../lib/schemeAllotment";
import { parseEposJson } from "../lib/eposJsonParser";
import { parseAfsoOwners, type FpsDirectoryEntry } from "../lib/fpsDirectory";
import { parseDailyTotals, type DayTotals } from "../lib/dailyVerify";
import { parseDayActivity, type ShopActivityDay } from "../lib/shopActivity";
import type { Transaction, GovStockRegisterEntry } from "../types";

/** Per-attempt limit for a portal request: 4 attempts + backoff stay inside the 60s serverless limit. */
const PORTAL_TIMEOUT_MS = 12_000;

const EPOS_URL = "https://epos.mahafood.gov.in/Epos_Spring/fps/fpstransactionwitoutcatptcha";
const DAILY_TOTALS_URL = "https://epos.mahafood.gov.in/Epos_Spring/fps/dateWiseTransDetails";
const SCHEME_ALLOTMENT_ALL_URL = "https://epos.mahafood.gov.in/Epos_Spring/SchemeAllotmentAll/get_Scheme_Allot_All_FPS";
const SCHEME_ALLOTMENT_URL = "https://epos.mahafood.gov.in/Epos_Spring/SchemeAllotment/get_Scheme_Allot_FPS";
const STOCK_REGISTER_URL = "https://epos.mahafood.gov.in/Epos_Spring/fps/getfpsStockregister";
const AFSO_OWNERS_URL = "https://epos.mahafood.gov.in/Epos_Spring/api/fps/afsoOwnerDetails";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * This gov server's TLS handshake is observed to be intermittently flaky
 * (connection reset before the handshake completes, unrelated to request
 * content) — retried a few times with backoff before giving up.
 */
export class GovApiClient {
  /**
   * POSTs a JSON body to one of the portal's Epos_Spring endpoints and
   * returns the parsed JSON. Network/HTTP failures are retried; a response
   * that isn't JSON is not (it won't become JSON on a retry, and it means the
   * portal changed, not that it's unreachable).
   */
  private async postEposJson(url: string, payload: Record<string, string>, maxAttempts = 4): Promise<unknown> {
    return this.requestEposJson(url, { method: "POST", body: JSON.stringify(payload) }, maxAttempts);
  }

  /** GET with query parameters, same retry and parsing rules as postEposJson. */
  private async getEposJson(url: string, query: Record<string, string>, maxAttempts = 4): Promise<unknown> {
    return this.requestEposJson(`${url}?${new URLSearchParams(query).toString()}`, { method: "GET" }, maxAttempts);
  }

  private async requestEposJson(
    url: string,
    init: { method: "GET" | "POST"; body?: string },
    maxAttempts: number
  ): Promise<unknown> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let text: string;
      try {
        const response = await portalFetch(url, {
          method: init.method,
          headers: {
            ...(init.body ? { "Content-Type": "application/json" } : {}),
            "User-Agent": "Mozilla/5.0",
            Accept: "application/json, text/plain, */*",
            Origin: "https://epos.mahafood.gov.in",
            Referer: "https://epos.mahafood.gov.in/",
          },
          body: init.body,
          // A hung portal connection must not eat the whole serverless time limit.
          signal: AbortSignal.timeout(PORTAL_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw new Error(`ePOS API returned status ${response.status}`);
        }
        text = await response.text();
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts - 1) {
          await sleep(300 * 2 ** attempt + Math.random() * 200);
        }
        continue;
      }
      try {
        return JSON.parse(text);
      } catch {
        throw new Error(
          `ePOS API returned a non-JSON response — the portal format may have changed: ${text.slice(0, 120)}`
        );
      }
    }
    throw new Error(
      `Failed to reach ePOS API after ${maxAttempts} attempts: ${
        lastErr instanceof Error ? lastErr.message : String(lastErr)
      }`
    );
  }

  /**
   * The portal's transaction report moved (Nov 2026) from the
   * FPS_Trans_Details.jsp HTML table to a JSON endpoint that takes only
   * fps_id/month/year — district is implied by the FPS id. `_distCode` is
   * kept in the signature for callers.
   */
  async fetchTransactions(
    _distCode: string,
    fpsId: string,
    month: string,
    year: string,
    maxAttempts = 4
  ): Promise<{ transactions: Transaction[]; unknownColumns: string[] }> {
    const json = await this.postEposJson(
      EPOS_URL,
      { fps_id: fpsId, month: String(parseInt(month, 10)), year: String(year) },
      maxAttempts
    );
    return parseEposJson(json);
  }

  /** Every shop of one AFSO office, from the portal's public "FPS Details" directory. */
  async fetchAfsoOwners(officeCode: string): Promise<FpsDirectoryEntry[]> {
    const json = await this.getEposJson(AFSO_OWNERS_URL, { officeCode, status: "T" });
    return parseAfsoOwners(json, officeCode);
  }

  /** The portal's own per-day sales totals for a month — used only to verify our stored data. */
  async fetchDailyTotals(distCode: string, fpsId: string, month: string, year: string): Promise<DayTotals[]> {
    const json = await this.postEposJson(DAILY_TOTALS_URL, {
      dist_code: distCode,
      month: String(parseInt(month, 10)),
      year: String(year),
      fps_id: fpsId,
    });
    return parseDailyTotals(json);
  }

  /**
   * Any shop's distribution days for an allocation month, from the same
   * public day-wise report (the FPS number alone is enough; the district is
   * implied by it). Each day carries the cards served and the time of the
   * day's last transaction.
   */
  async fetchDayActivity(fpsId: string, month: string, year: string): Promise<ShopActivityDay[]> {
    const json = await this.postEposJson(DAILY_TOTALS_URL, {
      dist_code: "",
      month: String(parseInt(month, 10)),
      year: String(year),
      fps_id: fpsId,
    });
    return parseDayActivity(json);
  }

  /** The portal's own stock register for a month (opening, received, issued, closing per commodity). */
  async fetchStockRegister(
    _distCode: string,
    fpsId: string,
    month: string,
    year: string
  ): Promise<Omit<GovStockRegisterEntry, "fpsId" | "year" | "month" | "fetchedAt">[]> {
    const json = await this.postEposJson(STOCK_REGISTER_URL, {
      fps_id: fpsId,
      month: String(parseInt(month, 10)),
      year: String(year),
    });
    return parseStockRegisterJson(json, fpsId);
  }

  /**
   * This shop's allotment for a month. Prefers the portal's "Detailed
   * Allotment" report (every scheme, no allotment-type filter); falls back to
   * the "Scheme Wise Allotment" report for type REG (regular) if that fails.
   */
  async fetchSchemeAllotment(
    distCode: string,
    fpsId: string,
    month: string,
    year: string
  ): Promise<ShopSchemeAllotment | null> {
    const base = {
      month: String(parseInt(month, 10)),
      year: String(year),
      dist_code: distCode,
      afso_code: fpsId.trim().slice(0, 7),
    };
    try {
      const detailed = parseSchemeAllotment(await this.postEposJson(SCHEME_ALLOTMENT_ALL_URL, base), fpsId);
      if (detailed) return detailed;
    } catch (err) {
      console.error("Detailed allotment fetch failed; falling back to regular allotment", { err, fpsId, year, month });
    }
    const json = await this.postEposJson(SCHEME_ALLOTMENT_URL, { ...base, scheme_id: "0", type: "REG" });
    return parseSchemeAllotment(json, fpsId);
  }
}
