// For models that can't be held to a schema: tell them the JSON shape, then
// read their answer leniently, keeping each field only if it is valid.

import { ScanResult } from "./scan";

export const SCAN_JSON_INSTRUCTIONS = `Reply with one JSON object and nothing else, with exactly these keys (null when not shown or not readable):
{"document": "insurance_policy" | "registration_certificate" | "puc_certificate" | "vin_plate" | "battery_label" | "other",
 "registration_no": string, "vin": string, "make": string, "model": string,
 "fuel_type": "petrol" | "diesel" | "cng" | "lpg" | "electric" | "hybrid",
 "manufacture_year": number, "registration_date": "YYYY-MM-DD",
 "insurer": string, "policy_number": string, "insurance_expiry": "YYYY-MM-DD",
 "puc_expiry": "YYYY-MM-DD", "battery_brand": string,
 "battery_manufactured": "YYYY-MM-DD", "battery_warranty_until": "YYYY-MM-DD",
 "unclear": string}`;

/** The first balanced {...} in the text, skipping any prose or code fences around it. */
function firstObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

export function parseLooseScan(text: string): ScanResult | null {
  const raw = firstObject(text);
  if (!raw) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const input = obj as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(ScanResult.shape)) {
    let value = input[key];
    if (typeof value === "string") {
      value = value.trim();
      if (value === "" || /^(null|n\/a|na|none|unknown|-)$/i.test(value as string)) value = null;
      else if (key === "fuel_type") value = (value as string).toLowerCase();
      else if (key === "manufacture_year" && /^\d{4}$/.test(value as string)) value = Number(value);
    }
    const parsed = schema.safeParse(value ?? null);
    out[key] = parsed.success ? parsed.data : null;
  }
  if (out.document === null) out.document = "other";
  return ScanResult.parse(out);
}
