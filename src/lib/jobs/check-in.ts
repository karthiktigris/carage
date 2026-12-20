// Check-in form rules, kept apart from the server action so they can be tested.
import { istLocalToIso } from "../format";

export const PHOTO_KINDS = ["front", "rear", "left", "right", "odometer", "interior", "damage", "other"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export const PHOTO_LABELS: Record<PhotoKind, string> = {
  front: "Front",
  rear: "Rear",
  left: "Left side",
  right: "Right side",
  odometer: "Odometer and fuel gauge",
  interior: "Interior",
  damage: "Damage",
  other: "Other",
};

/** Shots asked for on every check-in, in walk-around order. */
export const REQUIRED_SHOTS: PhotoKind[] = ["front", "right", "rear", "left", "odometer", "interior"];

export const FUEL_LEVELS = [
  { pct: 0, label: "Empty" },
  { pct: 25, label: "¼" },
  { pct: 50, label: "½" },
  { pct: 75, label: "¾" },
  { pct: 100, label: "Full" },
] as const;

export const BELONGINGS = [
  "Spare wheel",
  "Jack and tools",
  "Stereo / screen",
  "Floor mats",
  "RC / documents",
  "Service book",
  "Phone charger",
  "Umbrella",
  "Second key",
] as const;

export type CheckInInput = {
  jobId: string;
  odometer: string;
  fuel: string;
  complaint: string;
  belongings: string[];
  belongingsOther: string;
  promisedAt: string;
  photos: string;
  signaturePath: string;
  signedName: string;
};

export type CheckInData = {
  jobId: string;
  odometerKm: number;
  fuelPct: number;
  complaint: string | null;
  belongings: string | null;
  promisedAt: string | null;
  photos: { kind: PhotoKind; path: string }[];
  signaturePath: string;
  signedName: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseCheckIn(
  input: CheckInInput,
  workshopId: string,
  now = new Date(),
): { ok: true; data: CheckInData } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!UUID.test(input.jobId)) errors.form = "The form expired. Reload the page and try again.";
  const folder = `${workshopId}/${input.jobId}/`;

  const odoDigits = input.odometer.replace(/[\s,]/g, "");
  const odometerKm = Number(odoDigits);
  if (!odoDigits) errors.odometer = "Enter the odometer reading.";
  else if (!/^\d+$/.test(odoDigits) || odometerKm > 2_000_000) errors.odometer = "Enter the reading in whole kilometres.";

  const fuelPct = Number(input.fuel);
  if (input.fuel === "" || !FUEL_LEVELS.some((f) => f.pct === fuelPct)) errors.fuel = "Pick the fuel level.";

  let photos: { kind: PhotoKind; path: string }[] = [];
  try {
    const parsed: unknown = JSON.parse(input.photos || "[]");
    if (!Array.isArray(parsed)) throw new Error();
    photos = parsed.map((p) => {
      const kind = (p as { kind?: unknown }).kind;
      const path = (p as { path?: unknown }).path;
      if (typeof kind !== "string" || !(PHOTO_KINDS as readonly string[]).includes(kind)) throw new Error();
      if (typeof path !== "string" || !path.startsWith(folder) || path.includes("..")) throw new Error();
      return { kind: kind as PhotoKind, path };
    });
  } catch {
    errors.photos = "Some photos didn't upload properly. Retake them.";
  }

  if (!input.signaturePath) errors.signature = "Ask the customer to sign.";
  else if (!input.signaturePath.startsWith(folder)) errors.signature = "The signature didn't upload properly. Sign again.";
  const signedName = input.signedName.trim();
  if (!signedName) errors.signedName = "Enter the name of the person signing.";

  let promisedAt: string | null = null;
  if (input.promisedAt) {
    promisedAt = istLocalToIso(input.promisedAt);
    if (!promisedAt) errors.promisedAt = "Pick a date and time.";
    else if (Date.parse(promisedAt) < now.getTime() - 60 * 60 * 1000) errors.promisedAt = "That time has already passed.";
  }

  const belongings = [
    ...input.belongings.filter((b) => (BELONGINGS as readonly string[]).includes(b)),
    ...input.belongingsOther.split(",").map((s) => s.trim()).filter(Boolean),
  ];

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      jobId: input.jobId,
      odometerKm,
      fuelPct,
      complaint: input.complaint.trim() || null,
      belongings: belongings.length ? belongings.join(", ") : null,
      promisedAt,
      photos,
      signaturePath: input.signaturePath,
      signedName,
    },
  };
}
