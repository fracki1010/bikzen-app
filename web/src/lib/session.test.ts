import { describe, expect, it } from "vitest";
import { sessionFromClaims } from "./session";

describe("sessionFromClaims", () => {
  it("is signed out without a user", () => {
    expect(sessionFromClaims(null)).toEqual({ status: "signed-out" });
  });

  it("maps an admin token to an admin session (AC: role from claims)", () => {
    expect(sessionFromClaims({ role: "admin", tenantId: "t1" })).toEqual({ status: "signed-in", role: "admin" });
  });

  it("maps a staff token to a staff session", () => {
    expect(sessionFromClaims({ role: "staff", tenantId: "t1" })).toEqual({ status: "signed-in", role: "staff" });
  });

  it("treats a token without a tenant or a known role as signed out", () => {
    expect(sessionFromClaims({ role: "admin" })).toEqual({ status: "signed-out" });
    expect(sessionFromClaims({ role: "owner", tenantId: "t1" })).toEqual({ status: "signed-out" });
  });

  it("maps a superadmin token to the platform session, without any shop", () => {
    expect(sessionFromClaims({ superadmin: true })).toEqual({ status: "platform" });
  });

  it("ignores a superadmin claim that is not exactly true", () => {
    expect(sessionFromClaims({ superadmin: "yes" })).toEqual({ status: "signed-out" });
  });
});
