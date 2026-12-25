import type { ComponentProps, ReactNode } from "react";

/** Small building blocks shared by the staff pages. */

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="min-w-0 border border-hairline bg-white px-4 py-4 md:px-5"
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** A label, its control and its error, joined for screen readers by the caller's id. */
export function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      {children}
      {help && (
        <p id={`${id}-help`} className="mt-1 text-stone">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 font-semibold text-ember">
          {error}
        </p>
      )}
    </div>
  );
}

/** Props that connect a control to the help and error text of its Field. */
export const describe = (id: string, error?: string, help = false) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby":
    [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
});

export const CONTROL =
  "min-h-11 w-full rounded-control border border-stone bg-white px-3 py-2 disabled:border-hairline disabled:bg-paper disabled:text-stone";

export function QuietButton(props: ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 rounded-control border border-charcoal bg-white px-4 font-semibold disabled:border-hairline disabled:text-stone ${props.className ?? ""}`}
    />
  );
}

/** Announces a saved change. The element stays in place so screen readers notice it. */
export function Saved({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="min-h-6 py-1 font-semibold text-pine">
      {children}
    </p>
  );
}
