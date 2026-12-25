import { WORDMARK_PATH, WORDMARK_VIEWBOX } from "./wordmark-path";

export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={WORDMARK_VIEWBOX} role="img" aria-label="Maison Ember" className={className}>
      <path fill="currentColor" d={WORDMARK_PATH} />
    </svg>
  );
}
