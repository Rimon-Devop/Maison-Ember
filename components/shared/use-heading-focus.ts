"use client";

import { useEffect, useRef } from "react";

/** Moves the focus to a view's title when the view replaces another one without a new page. */
export function useHeadingFocus() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return heading;
}
