import * as z from "zod/mini";

/** The one error shape the interface handles. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly correlationId?: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Codes our own database functions send. Their messages are written for people. */
const OWN_CODES = new Set([
  "changed_elsewhere",
  "confirmed_email_required",
  "demo_full",
  "demo_limit",
  "forbidden",
  "invalid",
  "limit_reached",
  "no_demo",
  "no_table",
  "not_allowed",
  "not_found",
  "not_ready",
  "out_of_stock",
  "quote_changed",
  "rate_limited",
  "sign_in_required",
  "unavailable",
]);

const AUTH_MESSAGES: Record<string, string> = {
  anonymous_provider_disabled: "Demos are not available right now.",
  email_not_confirmed: "Confirm your email first. Look for our message in your inbox.",
  insufficient_aal: "Enter the code from your authenticator app to continue.",
  invalid_credentials: "That email and password do not match an account.",
  mfa_challenge_expired: "That took too long. Enter a new code.",
  mfa_verification_failed: "That code is not right. Wait for the next one and try again.",
  otp_expired: "This link has expired or was already used. Ask for a new one.",
  over_email_send_rate_limit: "Please wait a minute before asking for another email.",
  over_request_rate_limit: "Too many attempts. Please wait and try again.",
  same_password: "Choose a password that differs from the current one.",
  session_not_found: "Please sign in again.",
  weak_password: "Use at least 12 characters.",
};

const Received = z.object({ code: z.string(), message: z.string() });
const Details = z.object({
  correlationId: z.string(),
  fieldErrors: z.record(z.string(), z.string()),
});

/** Turns anything that went wrong into an ApiError without repeating technical text. */
export function toApiError(cause: unknown): ApiError {
  if (cause instanceof ApiError) return cause;
  const received = Received.safeParse(cause);
  if (received.success) {
    const { code, message } = received.data;
    if (OWN_CODES.has(code)) {
      const text = (cause as { details?: unknown }).details;
      let details: unknown;
      try {
        details = JSON.parse(String(text));
      } catch {
        // The message alone is still useful.
      }
      const parsed = Details.safeParse(details);
      return parsed.success
        ? new ApiError(code, message, parsed.data.correlationId, parsed.data.fieldErrors)
        : new ApiError(code, message);
    }
    const known = AUTH_MESSAGES[code];
    if (known) return new ApiError(code, known);
    // An expired or refused token never reaches our functions.
    if (code === "PGRST301" || code === "PGRST303") {
      return new ApiError("sign_in_required", "Please sign in again.");
    }
  }
  return new ApiError(
    "unexpected",
    "The restaurant system did not answer as expected. Nothing was confirmed. Please try again.",
  );
}
