import type { ReactNode } from "react";
import { useLanguage } from "@/components/shared/language";
import { t } from "@/lib/words";

export interface FormField {
  name: string;
  label: string;
  type?: "text" | "email" | "date" | "number" | "password";
  options?: readonly string[];
  long?: boolean;
}

/** Shows the planned fields but stays switched off, so nobody types details that go nowhere. */
export function NotConnectedForm({
  title,
  notice,
  fields,
  action,
}: {
  title: string;
  notice: ReactNode;
  fields: readonly FormField[];
  action: string;
}) {
  useLanguage();
  const id = title.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="type-heading">
        {title}
      </h2>
      <p id={`${id}-notice`} className="mt-5 border-l-3 border-ember pl-4 text-lg">
        {notice}
      </p>
      <form aria-labelledby={id} aria-describedby={`${id}-notice`} className="mt-8">
        <fieldset disabled className="grid gap-5 sm:grid-cols-2">
          <legend className="sr-only">{t("{title}, not available yet", { title })}</legend>
          {fields.map((field) => (
            <label key={field.name} className={field.long ? "block sm:col-span-2" : "block"}>
              <span className="mb-2 block font-semibold">{field.label}</span>
              {field.options ? (
                <select name={field.name} className="field">
                  {field.options.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              ) : field.long ? (
                <textarea name={field.name} rows={4} className="field" />
              ) : (
                <input name={field.name} type={field.type ?? "text"} className="field" />
              )}
            </label>
          ))}
          <button type="submit" className="button-ember sm:col-span-2 sm:justify-self-start">
            {action}
          </button>
        </fieldset>
      </form>
    </section>
  );
}
