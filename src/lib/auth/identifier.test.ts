import { describe, expect, it } from "vitest";
import { parseOtp, parseSignInIdentifier } from "./identifier";

describe("parseSignInIdentifier", () => {
  it("reads Indian mobile numbers in common formats", () => {
    expect(parseSignInIdentifier("+91 98765 43210")).toEqual({ kind: "phone", phone: "9876543210", e164: "+919876543210" });
    expect(parseSignInIdentifier("09876543210")).toMatchObject({ phone: "9876543210" });
  });

  it("reads emails case-insensitively", () => {
    expect(parseSignInIdentifier("  Ravi@Garage.in ")).toEqual({ kind: "email", email: "ravi@garage.in" });
  });

  it("rejects anything else", () => {
    expect(parseSignInIdentifier("12345")).toBeNull();
    expect(parseSignInIdentifier("ravi@")).toBeNull();
    expect(parseSignInIdentifier("")).toBeNull();
  });
});

describe("parseOtp", () => {
  it("accepts 6-digit codes with spaces", () => {
    expect(parseOtp("123 456")).toBe("123456");
    expect(parseOtp("12a456")).toBeNull();
  });
});
