import { describe, expect, it } from "vitest";
import { normalizeIndianMobile } from "./phone";

describe("normalizeIndianMobile", () => {
  it.each([
    ["9842192638", "9842192638"],
    ["+91 98421 92638", "9842192638"],
    ["919443176454", "9443176454"],
    ["09842192638", "9842192638"],
    ["99999999", null],
    ["2", null],
    ["971558847678", null], // UAE number
    ["5842192638", null],
    ["", null],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeIndianMobile(input)).toBe(expected);
  });
});
