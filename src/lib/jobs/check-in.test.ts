import { describe, expect, it } from "vitest";
import { parseCheckIn, type CheckInInput } from "./check-in";

const WS = "11000000-0000-0000-0000-000000000001";
const JOB = "41000000-0000-0000-0000-000000000001";
const base: CheckInInput = {
  jobId: JOB,
  odometer: "61,250",
  fuel: "50",
  complaint: "  Brake noise ",
  belongings: ["Spare wheel", "Not a real item"],
  belongingsOther: "Child seat, ",
  promisedAt: "2026-12-21T17:30",
  photos: JSON.stringify([{ kind: "front", path: `${WS}/${JOB}/front-1.jpg` }]),
  signaturePath: `${WS}/${JOB}/signature.png`,
  signedName: " Ravi ",
};
const now = new Date("2026-12-20T06:00:00Z");

describe("parseCheckIn", () => {
  it("accepts a complete check-in", () => {
    const r = parseCheckIn(base, WS, now);
    expect(r).toEqual({
      ok: true,
      data: {
        jobId: JOB,
        odometerKm: 61250,
        fuelPct: 50,
        complaint: "Brake noise",
        belongings: "Spare wheel, Child seat",
        promisedAt: "2026-12-21T12:00:00.000Z",
        photos: [{ kind: "front", path: `${WS}/${JOB}/front-1.jpg` }],
        signaturePath: `${WS}/${JOB}/signature.png`,
        signedName: "Ravi",
      },
    });
  });

  it("requires odometer, fuel and signature", () => {
    const r = parseCheckIn({ ...base, odometer: "", fuel: "", signaturePath: "", signedName: "" }, WS, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["fuel", "odometer", "signature", "signedName"]);
  });

  it("rejects files outside this job's folder", () => {
    const r = parseCheckIn({ ...base, photos: JSON.stringify([{ kind: "front", path: `${WS}/other/front.jpg` }]) }, WS, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.photos).toBeDefined();
    const s = parseCheckIn({ ...base, signaturePath: "elsewhere/sig.png" }, WS, now);
    expect(s.ok).toBe(false);
  });

  it("rejects odd fuel levels and a promised time in the past", () => {
    const r = parseCheckIn({ ...base, fuel: "30", promisedAt: "2026-12-19T10:00" }, WS, now);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.fuel).toBeDefined();
      expect(r.errors.promisedAt).toBeDefined();
    }
  });
});
