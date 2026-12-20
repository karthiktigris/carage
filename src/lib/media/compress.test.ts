import { describe, expect, it } from "vitest";
import { scaledSize } from "./compress";

describe("scaledSize", () => {
  it("shrinks the long edge to 1600", () => {
    expect(scaledSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(scaledSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
  });
  it("never enlarges", () => {
    expect(scaledSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
