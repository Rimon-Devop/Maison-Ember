/** Private links to one booking or waitlist place. */

export type LinkKind = "booking" | "wait";
export interface GuestLink {
  kind: LinkKind;
  token: string;
}
const KEY = "maison-ember-link";
const SHAPE = /^[A-Za-z0-9_-]{43}$/;

const parse = (text: string): GuestLink | null => {
  const params = new URLSearchParams(text);
  for (const kind of ["booking", "wait"] as const) {
    const token = params.get(kind);
    if (token && SHAPE.test(token)) return { kind, token };
  }
  return null;
};

export const linkHash = ({ kind, token }: GuestLink) => `#${kind}=${token}`;

/** The secret stands after #, which browsers never send to a server or in a referrer. */
export const linkAddress = (link: GuestLink) =>
  `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/manage-booking/${linkHash(link)}`;

let current: GuestLink | null | undefined;
const listeners = new Set<() => void>();

/** Keeps the link for this tab only, so a refresh still works after the address is cleaned. */
export function keepLink(link: GuestLink | null): void {
  current = link;
  try {
    if (link) sessionStorage.setItem(KEY, linkHash(link).slice(1));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Without storage the link lasts until the page closes.
  }
  for (const listener of listeners) listener();
}

export const watchLink = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("hashchange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", listener);
  };
};

/** Reads the link from the address once and removes it from there and from the history. */
export function readLink(): GuestLink | null {
  if (window.location.hash.length > 1) {
    const found = parse(window.location.hash.slice(1));
    window.history.replaceState(window.history.state, "", window.location.pathname);
    current = found;
    try {
      if (found) sessionStorage.setItem(KEY, linkHash(found).slice(1));
    } catch {
      // As above.
    }
  } else if (current === undefined) {
    try {
      current = parse(sessionStorage.getItem(KEY) ?? "");
    } catch {
      current = null;
    }
  }
  return current ?? null;
}
