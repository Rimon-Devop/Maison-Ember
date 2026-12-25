import { expect, test } from "vitest";
import { ApiError, toApiError } from "@/lib/api/errors";

test("keeps our own message, reference and field errors", () => {
  const error = toApiError({
    code: "invalid",
    message: "Check the form.",
    details: JSON.stringify({ correlationId: "abc", fieldErrors: { displayName: "Too long" } }),
  });
  expect(error).toMatchObject({
    code: "invalid",
    message: "Check the form.",
    correlationId: "abc",
    fieldErrors: { displayName: "Too long" },
  });
});

test("survives details that are missing or not JSON", () => {
  for (const details of [undefined, null, "not json", "[]"]) {
    expect(toApiError({ code: "forbidden", message: "Not allowed.", details })).toMatchObject({
      code: "forbidden",
      message: "Not allowed.",
      fieldErrors: {},
    });
  }
});

test("never repeats technical text", () => {
  for (const cause of [
    { code: "42501", message: "permission denied for table memberships" },
    { code: "23505", message: "duplicate key value violates unique constraint" },
    new TypeError("Failed to fetch"),
    "constructor",
    null,
    undefined,
  ]) {
    const error = toApiError(cause);
    expect(error.code).toBe("unexpected");
    expect(error.message).not.toMatch(/permission|constraint|fetch/);
  }
});

test("explains sign-in problems in plain words", () => {
  expect(toApiError({ code: "PGRST303", message: "JWT expired" })).toMatchObject({
    code: "sign_in_required",
    message: "Please sign in again.",
  });
  expect(toApiError({ code: "otp_expired", message: "x" }).message).toMatch(/expired/);
});

test("passes an ApiError through unchanged", () => {
  const error = new ApiError("demo_full", "Full");
  expect(toApiError(error)).toBe(error);
});
