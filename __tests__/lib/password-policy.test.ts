import { describe, expect, it } from "vitest";
import { newPasswordError, passwordPolicyMessage } from "@/lib/password-policy";
import { EntityApiError } from "@/types/general";
import { None, Some } from "@/types/option";

const apiError = (status: number, data: unknown) =>
  new EntityApiError(
    "PUT",
    "/users/u1/password",
    Object.assign(new Error("Request failed"), {
      isAxiosError: true,
      response: { status, statusText: "Error", data },
    })
  );

describe("newPasswordError", () => {
  it("refuses blank, short and long passwords", () => {
    expect(newPasswordError("   ")).toEqual(Some("Password cannot be empty or whitespace"));
    expect(newPasswordError("a".repeat(11))).toEqual(Some("Password must be at least 12 characters"));
    expect(newPasswordError("a".repeat(129))).toEqual(Some("Password must be at most 128 characters"));
  });

  it("accepts 12 to 128 characters", () => {
    expect(newPasswordError("a".repeat(12))).toBe(None);
    expect(newPasswordError("a".repeat(128))).toBe(None);
  });

  it("counts characters, not UTF-16 units", () => {
    expect(newPasswordError("😀".repeat(12))).toBe(None);
    expect(newPasswordError("😀".repeat(11))).toEqual(Some("Password must be at least 12 characters"));
  });
});

describe("passwordPolicyMessage", () => {
  it("reads the message from a 422 validation_error", () => {
    const error = apiError(422, { error: "validation_error", message: "Password must be at least 12 characters" });
    expect(passwordPolicyMessage(error)).toEqual(Some("Password must be at least 12 characters"));
  });

  it("is None for other errors or a missing message", () => {
    expect(passwordPolicyMessage(apiError(422, { error: "validation_error" }))).toBe(None);
    expect(passwordPolicyMessage(apiError(401, { error: "validation_error", message: "x" }))).toBe(None);
    expect(passwordPolicyMessage(new Error("plain"))).toBe(None);
  });
});
