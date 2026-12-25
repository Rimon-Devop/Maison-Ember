"use client";

import { register, requestReset } from "@/lib/api/session";
import { AuthForm } from "./auth-form";

export function RegisterForm() {
  return (
    <AuthForm
      title="Your sign-in details"
      action="Create account"
      password="new"
      onSubmit={({ email, password }) => register(email, password)}
      done="Check your inbox. If this address can be used, we have sent a link to confirm it. The link works for one hour."
    />
  );
}

export function ResetForm() {
  return (
    <AuthForm
      title="Where should we send the link?"
      action="Send reset link"
      onSubmit={({ email }) => requestReset(email)}
      done="Check your inbox. If this address has an account, we have sent a link. The link works for one hour."
    />
  );
}
