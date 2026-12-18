export interface FamilyMember {
  msNo: number;
  nameEng: string;
  nameLL?: string;
  hofn?: string;
  memberId?: string;
  age?: string;
  uid?: string;
  mobile?: string;
  relation?: string;
  motherName?: string;
  fatherName?: string;
  gender?: string;
}

export interface Customer {
  srcNo: string;
  name: string;
  lastDispatched?: string;
  scheme?: "PHH" | "AAY";
  /** Scheme exactly as in the beneficiary file (AAY, PHH, NPH, ANNAPURNA, …). */
  schemeName?: string;
  sNo?: number;
  areaType?: string;
  status?: string;
  memberCount?: number;
  mobile?: string;
  familyHead?: string;
  members?: FamilyMember[];
  disabled?: boolean;
  disabledReason?: string;
  disabledAt?: string;
  // From the government beneficiary file ("FPS-wise RC & Member Details").
  /** FPS whose file this card last came from ("" / undefined = own, imported before this existed). */
  sourceFpsId?: string;
  sourceFpsName?: string;
  /** When this card was last present in an uploaded file (ISO). */
  portalSyncedAt?: string;
  approvalDate?: string;
  approvedBy?: string;
  /** "A" (Verified and Approved) / "U" (Yet to be Scanned). */
  statusCode?: string;
  /** The head's mobile exactly as in the file, usually masked. */
  portalMobile?: string;
}

export interface Transaction {
  id: string;
  slNo: number;
  srcNo: string;
  scheme: "PHH" | "AAY";
  availType: "Authenticated" | "OTP" | "IRIS";
  receiptNo: string;
  date: string;
  wheat: number;
  rice: number;
  sugar: number;
  saree: number;
  jowar: number;
  amount: number;
  portability: string;
  authTransTime?: string;
  /** Quantities from ePOS commodity columns without a dedicated field, keyed by header text. */
  extraItems?: Record<string, number>;
  customerName?: string;
  monthDate?: string;
  /** Allocation (ration) month the record belongs to on the portal — not always the calendar month of `date`. */
  year?: string;
  month?: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  unit: string;
  txField: "wheat" | "rice" | "sugar" | "jowar" | "";
  active: boolean;
}

export interface InventoryLedgerEntry {
  fpsId: string;
  year: string;
  month: string;
  itemId: string;
  opening: number;
  received: number;
  distributed: number;
  closing: number;
}

export interface GovStockRegisterEntry {
  fpsId: string;
  year: string;
  month: string;
  commodity: string;
  unit: string;
  alloted: number;
  /** Allotment per scheme (PHH, AAY, …), from the Detailed Allotment report. */
  allotedByScheme?: Record<string, number>;
  opening: number;
  receivedRegular: number;
  receivedExtra: number;
  receivedMoved: number;
  issued: number;
  closing: number;
  fetchedAt: string;
}

export interface ScmInventoryTransaction {
  id?: string;
  fpsId: string;
  truckChitNo: string;
  roNo: string;
  year: string;
  month: string;
  scheme: string;
  commodity: string;
  unit: string;
  allocatedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  transactionDate?: string;
  sourceIdentifier: string;
  importedAt?: string;
  districtCode?: string;
}

export interface InventoryMonthlySummary {
  fpsId: string;
  year: string;
  month: string;
  scheme: string;
  commodity: string;
  /** Previous month's closing for the same scheme × commodity. */
  openingStock: number;
  receivedQty: number;
  distributedQty: number;
  closingStock: number;
  truckChitCount: number;
  roCount: number;
  importedAt?: string;
}

export interface AppUser {
  fpsId: string;
  distCode: string;
  username: string;
  passwordHash: string;
  displayName: string;
  role: "dealer" | "admin";
  createdAt: string;
  active: boolean;
  /** Schemes shown in Customer Master; empty or missing = all. */
  visibleSchemes?: string[];
}

export interface MonthLock {
  fpsId: string;
  year: string;
  month: string;
  status: "live" | "synced_locked";
  lastSyncedAt: string;
  recordCount: number;
}

/** Particular key (e.g. "wheat") -> hand-entered PHH/AAY figures. */
export type ManualGoshwaraEntries = Record<string, { phh: number; aay: number }>;

/**
 * Daily goshwara: the month's start stock per item key, as the dealer
 * corrected it (it starts from the government stock register).
 */
export type GoshwaraStartEntries = Record<string, { opening: number; received: number }>;

export interface GoshwaraStartStock {
  fpsId: string;
  year: string;
  month: string;
  entries: GoshwaraStartEntries;
  updatedAt: string;
}

export interface ManualGoshwara {
  fpsId: string;
  year: string;
  month: string;
  entries: ManualGoshwaraEntries;
  updatedAt: string;
}

/**
 * Hand-entered machine distribution for one item in one month. `opening` is
 * only kept for an item's first recorded month: after that the opening is
 * the previous month's closing, worked out when read.
 */
export interface MachineDistributionItem {
  opening: number | null;
  allotted: number;
  /** Permit issued with the allotment, as written on it; "" when not entered. */
  permitNo: string;
  /** Permit issue date, "YYYY-MM-DD"; "" when not entered. */
  permitDate: string;
  distributed: number;
}

/** Item key (e.g. "wheat") -> that month's figures. */
export type MachineDistributionEntries = Record<string, MachineDistributionItem>;

export interface MachineDistribution {
  fpsId: string;
  year: string;
  month: string;
  entries: MachineDistributionEntries;
  updatedAt: string;
}

export interface StoredTransaction extends Transaction {
  fpsId: string;
  year: string;
  month: string;
  fetchedAt: string;
  source: "api" | "manual";
}

/** A dealer's saved contact details for another shop (FPS) whose cards collect at theirs. */
export interface OtherShop {
  /** The dealer who saved it. */
  fpsId: string;
  /** The other shop's FPS number, as the ePOS portability column shows it. */
  shopFpsId: string;
  shopName: string;
  dealerName: string;
  mobile: string;
  altMobile: string;
  address: string;
  notes: string;
  updatedAt: string;
}

export type { FpsDirectoryEntry } from "./lib/fpsDirectory";

/** The footer summary printed at the bottom of a beneficiary file; null = not in the file. */
export type BeneficiaryFooter = Record<
  | "totalCards" | "femaleHof" | "maleHof" | "totalMembers"
  | "age0to5" | "age5to12" | "age12to60" | "age60plus"
  | "validUid" | "invalidUid" | "validMobile" | "invalidMobile"
  | "female" | "male",
  number | null
> & { maleHofn: string | null; femaleHofn: string | null };

/** One beneficiary-file upload: the file's header and footer, and what the merge did. */
export interface BeneficiaryImport {
  id: string;
  fpsId: string;
  sourceFpsId: string;
  sourceFpsName: string;
  district: string;
  dfso: string;
  tfso: string;
  officeCode: string;
  fileName: string;
  importedAt: string;
  cards: number;
  members: number;
  aayCards: number;
  phhCards: number;
  footer: BeneficiaryFooter;
  newCards: number;
  updatedCards: number;
  missingCards: number;
}
