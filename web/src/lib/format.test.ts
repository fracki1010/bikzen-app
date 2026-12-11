import { describe, expect, it } from "vitest";
import { formatDate } from "./format";

describe("formatDate", () => {
  it("shows stored ISO dates as dd/mm/yyyy", () => {
    expect(formatDate("2026-12-11")).toBe("11/12/2026");
  });

  it("returns anything else unchanged", () => {
    expect(formatDate("11/12/2026")).toBe("11/12/2026");
  });
});
