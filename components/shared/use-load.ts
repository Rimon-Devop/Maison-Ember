"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { signOut } from "@/lib/api/session";
import { type ApiError, toApiError } from "@/lib/api/errors";

/**
 * Loads data again whenever the key changes, and ignores a reply that a newer request has
 * overtaken. The previous data stays visible until the new reply arrives.
 */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const start = useEffectEvent(load);
  useEffect(() => {
    let current = true;
    start().then(
      (value) => {
        if (!current) return;
        setData(value);
        setError(null);
      },
      (cause) => {
        if (!current) return;
        const failure = toApiError(cause);
        setError(failure);
        // The server no longer accepts this session, so stop showing its pages.
        if (failure.code === "sign_in_required") void signOut().catch(() => {});
      },
    );
    return () => {
      current = false;
    };
  }, [key]);
  return { data, error };
}
