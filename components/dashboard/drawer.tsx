"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** A side panel over the page. The native dialog keeps the focus inside and closes on Escape. */
export function Drawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Closes before React removes it, so the browser gives the focus back to the opening button.
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="my-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-[36rem] overflow-y-auto border-l border-charcoal bg-white text-charcoal backdrop:bg-charcoal/50"
    >
      <div className="flex min-h-14 items-center justify-between gap-4 border-b border-hairline px-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} className="link min-h-11 px-2">
          Close
        </button>
      </div>
      <div className="px-5 py-5">{children}</div>
    </dialog>
  );
}
