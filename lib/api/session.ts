"use client";

import { useEffect, useState } from "react";
import { getClient, type Client } from "./client";
import { ApiError, toApiError } from "./errors";

export interface SessionUser {
  id: string;
  email: string | null;
  isDemo: boolean;
}
export type SessionState =
  { status: "loading" } | { status: "signed-out" } | { status: "signed-in"; user: SessionUser };

/** Follows sign-in and sign-out, including from another tab. Rights are always read separately. */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    getClient().then(
      (client) => {
        if (cancelled) return;
        const { data } = client.auth.onAuthStateChange((_event, session) => {
          setState((current) => {
            if (!session) return { status: "signed-out" };
            const { id, email, is_anonymous: anonymous } = session.user;
            // A refreshed token is the same person, so nothing on the page should reload.
            if (current.status === "signed-in" && current.user.id === id) return current;
            return {
              status: "signed-in",
              user: { id, email: email || null, isDemo: anonymous ?? false },
            };
          });
        });
        stop = () => data.subscription.unsubscribe();
      },
      () => setState({ status: "signed-out" }),
    );
    return () => {
      cancelled = true;
      stop();
    };
  }, []);
  return state;
}

async function run(action: (auth: Client["auth"]) => Promise<{ error: unknown }>): Promise<void> {
  try {
    const { error } = await action((await getClient()).auth);
    if (error) throw error;
  } catch (cause) {
    throw toApiError(cause);
  }
}

const callbackUrl = () =>
  `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/auth/callback/`;

export const signIn = (email: string, password: string) =>
  run((auth) => auth.signInWithPassword({ email, password }));
export const signInForDemo = () => run((auth) => auth.signInAnonymously());
export const register = (email: string, password: string) =>
  run((auth) => auth.signUp({ email, password, options: { emailRedirectTo: callbackUrl() } }));
export const requestReset = (email: string) =>
  run((auth) => auth.resetPasswordForEmail(email, { redirectTo: callbackUrl() }));
export const setPassword = (password: string) => run((auth) => auth.updateUser({ password }));
export const confirmLink = (type: "signup" | "recovery", tokenHash: string) =>
  run((auth) => auth.verifyOtp({ type, token_hash: tokenHash }));

/** Always clears this browser, even if the server cannot be reached to end the session there. */
export async function signOut(): Promise<void> {
  try {
    await run((auth) => auth.signOut());
  } catch {
    await run((auth) => auth.signOut({ scope: "local" }));
    throw new ApiError(
      "sign_out_partial",
      "You are signed out on this device, but the server did not confirm it.",
    );
  }
}
