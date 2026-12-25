"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import {
  FIELD_LIMITS,
  type FieldRule,
  type FieldValue,
  PAGE_KEYS,
  type PageKey,
  PAGES,
  type Pair,
} from "@/features/content/fields";
import { listDocuments, listPhotos, type StaffPhoto } from "@/lib/api/content";
import { parsePage } from "@/lib/api/public-documents";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { type OpenDocument, PublishPanel, useDocument } from "./document";
import { PhotoLibrary } from "./photo-library";
import { photoName, PhotoSelect } from "./photo-select";
import { useWorkspace } from "./workspace";

export function CmsPage() {
  const { branch, version } = useWorkspace();
  const [chosen, setChosen] = useState<PageKey>("home");
  const { data, error } = useLoad(`${branch.org_id} ${version}`, async () => {
    const [documents, photos] = await Promise.all([
      listDocuments(branch.location_id),
      listPhotos(branch.location_id),
    ]);
    return { documents: documents.filter((item) => item.kind === "page"), photos };
  });
  const summary = (key: PageKey) =>
    data?.documents.find((item) => item.key === key && item.locale === "en");
  const id = summary(chosen)?.document_id;

  return (
    <>
      <h1 className="text-2xl font-bold">Website</h1>
      <p className="mt-2 max-w-[65ch] text-stone">
        These pages belong to all restaurants together. Menus, opening hours and restaurant details
        have their own pages here.
      </p>
      <div className="mt-4 empty:hidden">
        <ErrorNote error={error} />
        {!data && !error && <p role="status">Loading the pages</p>}
      </div>
      {data && (
        <nav aria-label="Website pages" className="mt-5 border-b border-hairline">
          <ul className="flex flex-wrap gap-x-6">
            {[...PAGE_KEYS, "photos" as const].map((key) => (
              <li key={key}>
                {key === "photos" ? (
                  <a href="#photographs" className="block min-h-11 content-center underline">
                    Photographs
                  </a>
                ) : (
                  <button
                    type="button"
                    aria-current={key === chosen ? "true" : undefined}
                    onClick={() => setChosen(key)}
                    className="-mb-px min-h-11 border-b-3 border-transparent aria-[current]:border-charcoal aria-[current]:font-semibold"
                  >
                    {PAGES[key].name}
                    {summary(key)?.changed && <span className="text-ember"> (not published)</span>}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </nav>
      )}
      {data && id && <Editor key={id} id={id} page={chosen} photos={data.photos} />}
      {data && (
        <div id="photographs" className="mt-6 scroll-mt-4">
          <PhotoLibrary photos={data.photos} />
        </div>
      )}
    </>
  );
}

function Editor({ id, page, photos }: { id: string; page: PageKey; photos: StaffPhoto[] }) {
  const { open, error } = useDocument(id);
  // Holds the copy that was edited, so loading a new copy also clears it.
  const [edited, setEdited] = useState<number | null>(null);
  const { branch } = useWorkspace();
  if (!open) {
    return (
      <div className="mt-4">
        <ErrorNote error={error} />
        {!error && <p role="status">Loading the page</p>}
      </div>
    );
  }
  const dirty = edited === open.copy;
  return (
    <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <PageForm
        key={open.copy}
        document={open}
        page={page}
        photos={photos}
        dirty={dirty}
        onDirty={(next) => setEdited(next ? open.copy : null)}
      />
      <PublishPanel
        document={open}
        problems={open.data.problems.length > 0 ? ["Fill in the missing fields"] : []}
        unsaved={dirty}
      >
        {!branch.is_demo && (
          <Link href={PAGES[page].path} className="link mt-1 inline-flex min-h-11 items-center">
            See the public page
          </Link>
        )}
      </PublishPanel>
    </div>
  );
}

function PageForm({
  document: item,
  page,
  photos,
  dirty,
  onDirty,
}: {
  document: OpenDocument;
  page: PageKey;
  photos: StaffPhoto[];
  dirty: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const [value, setValue] = useState<Record<string, FieldValue>>(() => ({
    ...parsePage(page, item.data.content),
  }));
  const [saved, setSaved] = useState(false);
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const rules: [string, FieldRule][] = Object.entries(PAGES[page].fields);

  return (
    <Panel title={PAGES[page].name}>
      {page === "policies" && (
        <p className="mt-2 border-l-3 border-ember pl-4">
          The privacy section is not editable here. It describes what the software stores, so it
          changes together with the software.
        </p>
      )}
      <form
        noValidate
        className="mt-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaved(false);
          if (await run(() => item.save(value))) {
            setSaved(true);
            onDirty(false);
          }
        }}
      >
        <fieldset disabled={!item.editable || busy} className="grid gap-5">
          <legend className="sr-only">{PAGES[page].name}</legend>
          {rules.map(([name, rule]) => (
            <FieldEditor
              key={name}
              id={`page-${name}`}
              rule={rule}
              value={value[name] ?? ""}
              error={errors[name]}
              photos={photos}
              onChange={(next) => {
                setValue({ ...value, [name]: next });
                setSaved(false);
                onDirty(true);
              }}
            />
          ))}
        </fieldset>
        {item.editable && (
          <div className="mt-5 grid justify-items-start gap-3">
            <ErrorNote error={error?.code === "invalid" ? null : error} />
            {Object.keys(errors).length > 0 && (
              <p role="alert" className="font-semibold text-ember">
                Not saved. Check the fields marked above.
              </p>
            )}
            {error?.code === "changed_elsewhere" && (
              <QuietButton
                onClick={() => {
                  onDirty(false);
                  void item.reload();
                }}
              >
                Load the latest version
              </QuietButton>
            )}
            <div className="flex flex-wrap items-center gap-x-5">
              <QuietButton type="submit" disabled={busy || !dirty}>
                Save the draft
              </QuietButton>
              <Saved>{saved && "Draft saved. Guests do not see it yet."}</Saved>
            </div>
          </div>
        )}
      </form>
    </Panel>
  );
}

function FieldEditor({
  id,
  rule,
  value,
  error,
  photos,
  onChange,
}: {
  id: string;
  rule: FieldRule;
  value: FieldValue;
  error?: string;
  photos: StaffPhoto[];
  onChange: (value: FieldValue) => void;
}) {
  if (typeof value === "string") {
    if (rule.kind === "photo") {
      return (
        <PhotoSelect
          id={id}
          label={rule.label}
          photos={photos}
          value={value}
          error={error}
          onChange={(next) => onChange(next ?? "")}
        />
      );
    }
    const props = {
      ...describe(id, error, rule.help !== undefined),
      value,
      maxLength: rule.kind === "line" ? FIELD_LIMITS.line : FIELD_LIMITS.text,
      className: CONTROL,
    };
    return (
      <Field id={id} label={rule.label} help={rule.help} error={error}>
        {rule.kind === "line" ? (
          <input {...props} onChange={(event) => onChange(event.target.value)} />
        ) : (
          <textarea {...props} rows={3} onChange={(event) => onChange(event.target.value)} />
        )}
      </Field>
    );
  }
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="font-semibold">{rule.label}</legend>
      {rule.kind === "photos" && (
        <PhotoList id={id} value={value as string[]} photos={photos} onChange={onChange} />
      )}
      {rule.kind === "points" && (
        <Entries
          id={id}
          value={value as string[]}
          empty=""
          onChange={onChange}
          render={(entry, set, entryId, n) => (
            <Field id={entryId} label={`Point ${n}`}>
              <textarea
                id={entryId}
                rows={2}
                maxLength={FIELD_LIMITS.point}
                value={entry}
                onChange={(event) => set(event.target.value)}
                className={CONTROL}
              />
            </Field>
          )}
        />
      )}
      {rule.kind === "pairs" && (
        <Entries
          id={id}
          value={value as Pair[]}
          empty={{ title: "", text: "" }}
          onChange={onChange}
          render={(entry, set, entryId, n) => (
            <div className="grid gap-2">
              <Field id={`${entryId}-title`} label={`Entry ${n}, heading`}>
                <input
                  id={`${entryId}-title`}
                  maxLength={FIELD_LIMITS.line}
                  value={entry.title}
                  onChange={(event) => set({ ...entry, title: event.target.value })}
                  className={CONTROL}
                />
              </Field>
              <Field id={`${entryId}-text`} label={`Entry ${n}, text`}>
                <textarea
                  id={`${entryId}-text`}
                  rows={2}
                  maxLength={FIELD_LIMITS.text}
                  value={entry.text}
                  onChange={(event) => set({ ...entry, text: event.target.value })}
                  className={CONTROL}
                />
              </Field>
            </div>
          )}
        />
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 font-semibold text-ember">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Moves the entry at `index` one place up. */
const up = <T,>(list: readonly T[], index: number): T[] => {
  const next = [...list];
  next.splice(index - 1, 0, ...next.splice(index, 1));
  return next;
};

function Entries<T extends string | Pair>({
  id,
  value,
  empty,
  onChange,
  render,
}: {
  id: string;
  value: T[];
  empty: T;
  onChange: (value: FieldValue) => void;
  render: (entry: T, set: (entry: T) => void, id: string, number: number) => React.ReactNode;
}) {
  const emit = (next: T[]) => onChange(next as string[] | Pair[]);
  return (
    <>
      <ol className="mt-2 grid gap-4">
        {value.map((entry, index) => (
          <li key={index} className="border-l-2 border-hairline pl-3">
            {render(
              entry,
              (next) => emit(value.map((other, i) => (i === index ? next : other))),
              `${id}-${index}`,
              index + 1,
            )}
            <p className="flex gap-x-5">
              {index > 0 && (
                <button
                  type="button"
                  className="link min-h-11"
                  onClick={() => emit(up(value, index))}
                >
                  Move up<span className="sr-only"> entry {index + 1}</span>
                </button>
              )}
              {value.length > 1 && (
                <button
                  type="button"
                  className="link min-h-11"
                  onClick={() => emit(value.filter((_, i) => i !== index))}
                >
                  Remove<span className="sr-only"> entry {index + 1}</span>
                </button>
              )}
            </p>
          </li>
        ))}
      </ol>
      {value.length < FIELD_LIMITS.entries && (
        <button type="button" className="link min-h-11" onClick={() => emit([...value, empty])}>
          Add an entry
        </button>
      )}
    </>
  );
}

function PhotoList({
  id,
  value,
  photos,
  onChange,
}: {
  id: string;
  value: string[];
  photos: StaffPhoto[];
  onChange: (value: FieldValue) => void;
}) {
  const unused = photos.filter((photo) => photo.status === "approved" && !value.includes(photo.id));
  const name = (key: string) => {
    const photo = photos.find((item) => item.id === key);
    return photo ? photoName(photo) : key;
  };
  return (
    <>
      <ol className="mt-2 grid gap-x-8 md:grid-cols-2">
        {value.map((key, index) => (
          <li
            key={key}
            className="flex flex-wrap items-center justify-between gap-x-4 border-b border-hairline"
          >
            <span>
              {index + 1}. {name(key)}
            </span>
            <span className="flex gap-x-4">
              {index > 0 && (
                <button
                  type="button"
                  className="link min-h-11"
                  onClick={() => onChange(up(value, index))}
                >
                  Move up<span className="sr-only"> {name(key)}</span>
                </button>
              )}
              {value.length > 1 && (
                <button
                  type="button"
                  className="link min-h-11"
                  onClick={() => onChange(value.filter((other) => other !== key))}
                >
                  Remove<span className="sr-only"> {name(key)}</span>
                </button>
              )}
            </span>
          </li>
        ))}
      </ol>
      {unused.length > 0 && value.length < FIELD_LIMITS.photos && (
        <div className="mt-3 max-w-90">
          <Field id={`${id}-add`} label="Add a photograph at the end">
            <select
              id={`${id}-add`}
              value=""
              onChange={(event) => event.target.value && onChange([...value, event.target.value])}
              className={CONTROL}
            >
              <option value="">Choose one to add</option>
              {unused.map((photo) => (
                <option key={photo.id} value={photo.id}>
                  {photoName(photo)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
    </>
  );
}
