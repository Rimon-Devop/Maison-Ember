"use client";

import { useState } from "react";
import { signOut } from "@/lib/api/session";
import { ApiError, toApiError } from "@/lib/api/errors";

/** Runs one request at a time and keeps its error. Resolves to true only after real success. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      const failure = toApiError(cause);
      setError(failure);
      // The server no longer accepts this session, so stop showing its pages.
      if (failure.code === "sign_in_required") void signOut().catch(() => {});
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error };
}

export function ErrorNote({ error }: { error: ApiError | null }) {
  return (
    <div role="alert">
      {error && (
        <p className="border-l-3 border-ember py-1 pl-4">
          {error.message}
          {error.correlationId && error.code !== "invalid" && (
            <span className="mt-1 block text-sm break-all text-stone">
              Reference {error.correlationId}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
