"use client";

import { useLanguage } from "@/components/shared/language";
import { register, requestReset } from "@/lib/api/session";
import { t } from "@/lib/words";
import { AuthForm } from "./auth-form";

export function RegisterForm() {
  useLanguage();
  return (
    <AuthForm
      title={t("Your sign-in details")}
      action={t("Create account")}
      password="new"
      onSubmit={({ email, password }) => register(email, password)}
      done={t(
        "Check your inbox. If this address can be used, we have sent a link to confirm it. The link works for one hour.",
      )}
    />
  );
}

export function ResetForm() {
  useLanguage();
  return (
    <AuthForm
      title={t("Where should we send the link?")}
      action={t("Send reset link")}
      onSubmit={({ email }) => requestReset(email)}
      done={t(
        "Check your inbox. If this address has an account, we have sent a link. The link works for one hour.",
      )}
    />
  );
}
