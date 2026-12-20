import { describe, expect, it } from "vitest";
import { vinFromBarcode } from "./vin-barcode";

describe("vinFromBarcode", () => {
  it("reads a plain VIN", () => {
    expect(vinFromBarcode("ma3ewde1s00123456")).toBe("MA3EWDE1S00123456");
  });
  it("drops the leading I of a Code 39 import label", () => {
    expect(vinFromBarcode("I1HGCM82633A004352")).toBe("1HGCM82633A004352");
  });
  it("finds a VIN inside other text", () => {
    expect(vinFromBarcode("VIN: 1HGCM82633A004352 / 2019")).toBe("1HGCM82633A004352");
  });
  it("returns null when there's no VIN", () => {
    expect(vinFromBarcode("HELLO")).toBeNull();
  });
});
