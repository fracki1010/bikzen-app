import { describe, expect, it } from "vitest";
import { formatPhone } from "./phone";

describe("formatPhone", () => {
  it("formats ten stored digits as area code, prefix and line", () => {
    expect(formatPhone("2615550000")).toBe("261 555-0000");
  });

  it("shows other lengths as stored", () => {
    expect(formatPhone("12345")).toBe("12345");
  });
});
