// GST arithmetic for estimates and invoices. The database works out the real
// figures (public.gst_line_amounts and public.issue_invoice in the billing
// migration); this copy gives the same answer for live previews, so keep the
// two in step. Money is handled in paise with BigInt so rounding matches
// PostgreSQL's numeric rounding (half away from zero) exactly.

export type LineInput = {
  qty: number;
  rate: number;
  discount?: number;
  taxRate: number | null;
  /** The rate already includes GST (parts at MRP). Labour is usually priced before GST. */
  includesTax: boolean;
};

export type LineAmounts = { taxable: number; tax: number; total: number };

/** Common GST slabs for workshop items. */
export const GST_RATES = [0, 5, 12, 18, 28] as const;

/** SAC for maintenance and repair of motor vehicles; used when a labour line has none. */
export const LABOUR_SAC = "998714";

const scaled = (value: number, places: number) => BigInt(Math.round(value * 10 ** places));

/** a / b rounded half away from zero (both BigInt, b > 0). */
function divRound(a: bigint, b: bigint): bigint {
  const neg = a < BigInt(0);
  const abs = neg ? -a : a;
  const q = (abs * BigInt(2) + b) / (BigInt(2) * b);
  return neg ? -q : q;
}

const toRupees = (paise: bigint) => Number(paise) / 100;

export function lineAmounts(line: LineInput): LineAmounts {
  const qtyMilli = scaled(line.qty || 0, 3);
  const ratePaise = scaled(line.rate || 0, 2);
  const discountPaise = scaled(line.discount || 0, 2);
  const taxBasis = scaled(line.taxRate ?? 0, 2); // 18% -> 1800
  const gross = divRound(qtyMilli * ratePaise, BigInt(1000)) - discountPaise;
  if (line.includesTax) {
    const taxable = divRound(gross * BigInt(10000), BigInt(10000) + taxBasis);
    return { taxable: toRupees(taxable), tax: toRupees(gross - taxable), total: toRupees(gross) };
  }
  const tax = divRound(gross * taxBasis, BigInt(10000));
  return { taxable: toRupees(gross), tax: toRupees(tax), total: toRupees(gross + tax) };
}

export type InvoiceTotals = {
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  /** Before rounding to the rupee. */
  exact: number;
  roundOff: number;
  total: number;
};

/** Totals for a set of lines, split into CGST and SGST, or IGST when the supply is interstate. */
export function invoiceTotals(lines: LineAmounts[], interstate: boolean): InvoiceTotals {
  let taxable = BigInt(0);
  let cgst = BigInt(0);
  let sgst = BigInt(0);
  let igst = BigInt(0);
  let total = BigInt(0);
  for (const l of lines) {
    const tax = scaled(l.tax, 2);
    taxable += scaled(l.taxable, 2);
    total += scaled(l.total, 2);
    if (interstate) igst += tax;
    else {
      const half = divRound(tax, BigInt(2));
      cgst += half;
      sgst += tax - half;
    }
  }
  const rounded = divRound(total, BigInt(100)) * BigInt(100);
  return {
    taxable: toRupees(taxable),
    cgst: toRupees(cgst),
    sgst: toRupees(sgst),
    igst: toRupees(igst),
    tax: toRupees(cgst + sgst + igst),
    exact: toRupees(total),
    roundOff: toRupees(rounded - total),
    total: toRupees(rounded),
  };
}

export const GSTIN_PATTERN = /^[0-9]{2}[A-Z0-9]{13}$/;

/** Upper-cased GSTIN without spaces, or null when blank. Throws nothing; check with isGstin. */
export function normalizeGstin(value: string | null | undefined): string | null {
  const v = (value ?? "").replace(/\s/g, "").toUpperCase();
  return v || null;
}

export function isGstin(value: string | null | undefined): boolean {
  return value != null && GSTIN_PATTERN.test(value);
}

/** Supply is interstate when the buyer's GSTIN is from another state than the outlet. */
export function isInterstate(supplierState: string | null, buyerGstin: string | null): boolean {
  const pos = buyerGstin && isGstin(buyerGstin) ? buyerGstin.slice(0, 2) : supplierState;
  return supplierState != null && pos != null && pos !== supplierState;
}

/** Financial year label, April to March: 20 Dec 2026 -> "26-27". */
export function financialYearLabel(isoDate: string): string {
  const [y, m] = isoDate.split("-").map(Number);
  const start = (m < 4 ? y - 1 : y) % 100;
  return `${String(start).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export const STATE_NAMES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
  "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands",
  "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};

export function stateLabel(code: string | null | undefined): string {
  if (!code) return "";
  return STATE_NAMES[code] ? `${STATE_NAMES[code]} (${code})` : code;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

/** Whole rupees in words, Indian style: 4249 -> "Rupees Four Thousand Two Hundred Forty Nine Only". */
export function rupeesInWords(amount: number): string {
  let n = Math.round(Math.abs(amount));
  if (n === 0) return "Rupees Zero Only";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${crore >= 100 ? belowThousand(crore) : belowHundred(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return `Rupees ${parts.join(" ")} Only`;
}

/** "₹1,180.50": two decimals, Indian grouping, for bills. */
export function formatMoney(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  const text = `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n))}`;
  return n < 0 ? `−${text}` : text;
}

/** Parse a money or quantity field ("1,180.50"); null when not a number. */
export function parseAmount(value: string | null | undefined): number | null {
  const v = (value ?? "").replace(/[,₹\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(v)) return null;
  return Number(v);
}
