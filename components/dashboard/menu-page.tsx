"use client";

import Link from "next/link";
import { useState } from "react";
import { DishRow } from "@/components/public/menu-board";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { menuAddress } from "@/features/locations/public";
import { MenuContent, type MenuItem, type MenuSection } from "@/features/menus/menu";
import {
  copyMenu,
  listDocuments,
  listPhotos,
  setSoldOut,
  type StaffPhoto,
} from "@/lib/api/content";
import { formatMinor } from "@/lib/money";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { DishForm, NEW_DISH } from "./dish-form";
import { type OpenDocument, PublishPanel, useDocument } from "./document";
import { PhotoSelect } from "./photo-select";
import { useWorkspace } from "./workspace";

const PROBLEMS: Record<string, string> = {
  empty: "Add at least one dish",
  prices: "Give every dish a price",
  empty_section: "Remove sections without dishes, or add dishes to them",
};

export function MenuPage() {
  const { branch } = useWorkspace();
  return (
    <>
      <h1 className="text-2xl font-bold">Menu, {branch.city}</h1>
      <FindMenu key={branch.location_id} />
    </>
  );
}

function FindMenu() {
  const { branch } = useWorkspace();
  const { data, error } = useLoad(branch.location_id, async () => {
    const [documents, photos] = await Promise.all([
      listDocuments(branch.location_id),
      listPhotos(branch.location_id),
    ]);
    return { id: documents.find((item) => item.kind === "menu")?.document_id, photos };
  });
  if (data?.id) return <Editor id={data.id} photos={data.photos} />;
  return (
    <div className="mt-4">
      <ErrorNote error={error} />
      {!error && <p role="status">Loading the menu</p>}
    </div>
  );
}

function Editor({ id, photos }: { id: string; photos: StaffPhoto[] }) {
  const { branch } = useWorkspace();
  const { open, error } = useDocument(id);
  if (!open) {
    return (
      <div className="mt-4">
        <ErrorNote error={error} />
        {!error && <p role="status">Loading the menu</p>}
      </div>
    );
  }
  return (
    <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="grid min-w-0 gap-6">
        <Dishes document={open} photos={photos} />
      </div>
      <div className="grid min-w-0 gap-6">
        <PublishPanel
          document={open}
          problems={open.data.problems.map((problem) => PROBLEMS[problem] ?? problem)}
        >
          {!branch.is_demo && branch.published && open.data.published_number && (
            <Link
              href={menuAddress(branch.slug)}
              className="link mt-1 inline-flex min-h-11 items-center"
            >
              See the public menu
            </Link>
          )}
        </PublishPanel>
        {open.editable && <CopyMenu document={open} />}
      </div>
    </div>
  );
}

const slugOf = (title: string) =>
  title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-$/, "");

function moved<T>(list: readonly T[], from: number, by: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(from + by, 0, item);
  return next;
}

function Dishes({ document: item, photos }: { document: OpenDocument; photos: StaffPhoto[] }) {
  const { branch, change } = useWorkspace();
  const { sections } = MenuContent.parse(item.data.content);
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const { run, busy, error } = useAction();

  const save = async (next: MenuSection[], message: string) => {
    setSaved("");
    await item.save({ sections: next });
    setSaved(message);
  };
  const quick = (next: MenuSection[], message: string) => void run(() => save(next, message));
  const count = sections.reduce((sum, section) => sum + section.items.length, 0);

  /** Removes the dish from its old place, then puts the edited one in its section. */
  async function saveDish(dish: MenuItem, sectionId: string, from: string, index: number | null) {
    const next = sections.map((section) => {
      const items = [...section.items];
      if (section.id === from && index !== null) {
        if (from === sectionId) items[index] = dish;
        else items.splice(index, 1);
      }
      if (section.id === sectionId && (from !== sectionId || index === null)) items.push(dish);
      return { ...section, items };
    });
    await save(next, `${dish.name} saved to the draft.`);
    setEditing(null);
  }

  return (
    <Panel title="Dishes in the draft">
      <p className="mt-1 text-stone">
        {count === 1 ? "1 dish" : `${count} dishes`} in {sections.length} sections. Guests see
        changes after you publish. Sold out applies at once.
      </p>
      <ErrorNote error={error} />
      {error?.code === "changed_elsewhere" && (
        <QuietButton className="mt-2" onClick={() => void item.reload()}>
          Load the latest version
        </QuietButton>
      )}
      <Saved>{saved}</Saved>
      {sections.map((section, s) => (
        <section key={section.id} aria-labelledby={`menu-${section.id}`} className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 border-b-2 border-charcoal pb-1">
            <h3 id={`menu-${section.id}`} className="text-lg font-semibold">
              {section.title}
            </h3>
            {item.editable && (
              <p className="flex flex-wrap gap-x-4">
                {s > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    className="link min-h-11"
                    onClick={() => quick(moved(sections, s, -1), `${section.title} moved up.`)}
                  >
                    Move up<span className="sr-only"> {section.title}</span>
                  </button>
                )}
                {section.items.length === 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    className="link min-h-11"
                    onClick={() =>
                      quick(
                        sections.filter((other) => other !== section),
                        `${section.title} removed.`,
                      )
                    }
                  >
                    Remove<span className="sr-only"> {section.title}</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={editing === `section ${section.id}`}
                  className="link min-h-11"
                  onClick={() =>
                    setEditing(editing === `section ${section.id}` ? null : `section ${section.id}`)
                  }
                >
                  Edit section<span className="sr-only"> {section.title}</span>
                </button>
                <button
                  type="button"
                  className="link min-h-11"
                  onClick={() => setEditing(`new ${section.id}`)}
                >
                  Add a dish<span className="sr-only"> to {section.title}</span>
                </button>
              </p>
            )}
          </div>
          {editing === `section ${section.id}` && (
            <SectionForm
              section={section}
              photos={photos}
              onSave={async (change) => {
                await save(
                  sections.map((other) => (other === section ? { ...section, ...change } : other)),
                  `${change.title} saved to the draft.`,
                );
                setEditing(null);
              }}
            />
          )}
          <ul>
            {section.items.map((dish, index) => {
              const key = dish.id ?? dish.code;
              const soldOut = dish.id !== null && item.data.sold_out.includes(dish.id);
              return (
                <li key={key} className="border-b border-hairline py-2.5">
                  <div className="grid gap-x-5 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <p>
                        <span className="font-semibold">{dish.name}</span>{" "}
                        <span className="text-stone">{dish.code}</span>
                      </p>
                      <p className="text-stone">
                        {dish.price === null
                          ? "No price yet"
                          : formatMinor(dish.price, branch.currency)}
                        {soldOut && <strong className="text-ember">, sold out</strong>}
                        {!dish.allergensVerified && ", allergens not verified"}
                      </p>
                    </div>
                    {item.editable && (
                      <p className="flex flex-wrap gap-x-4">
                        <button
                          type="button"
                          disabled={busy}
                          className="link min-h-11"
                          onClick={() =>
                            void run(async () => {
                              setSaved("");
                              if (!dish.id) return;
                              const id = dish.id;
                              await change(() => setSoldOut(branch.location_id, id, !soldOut));
                              await item.refresh();
                              setSaved(`${dish.name} is ${soldOut ? "available" : "sold out"}.`);
                            })
                          }
                        >
                          {soldOut ? "Back on the menu" : "Mark sold out"}
                          <span className="sr-only"> {dish.name}</span>
                        </button>
                        {index > 0 && (
                          <button
                            type="button"
                            disabled={busy}
                            className="link min-h-11"
                            onClick={() =>
                              quick(
                                sections.map((other) =>
                                  other === section
                                    ? { ...section, items: moved(section.items, index, -1) }
                                    : other,
                                ),
                                `${dish.name} moved up.`,
                              )
                            }
                          >
                            Move up<span className="sr-only"> {dish.name}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-expanded={editing === key}
                          className="link min-h-11 font-semibold"
                          onClick={() => setEditing(editing === key ? null : key)}
                        >
                          Edit<span className="sr-only"> {dish.name}</span>
                        </button>
                      </p>
                    )}
                  </div>
                  {editing === key && (
                    <DishForm
                      dish={dish}
                      sections={sections}
                      sectionId={section.id}
                      currency={branch.currency}
                      onClose={() => setEditing(null)}
                      onSave={(next, target) => saveDish(next, target, section.id, index)}
                      onRemove={async () => {
                        await save(
                          sections.map((other) =>
                            other === section
                              ? { ...section, items: section.items.filter((d) => d !== dish) }
                              : other,
                          ),
                          `${dish.name} removed from the draft.`,
                        );
                        setEditing(null);
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {editing === `new ${section.id}` && (
            <DishForm
              dish={NEW_DISH}
              sections={sections}
              sectionId={section.id}
              currency={branch.currency}
              onClose={() => setEditing(null)}
              onSave={(next, target) => saveDish(next, target, section.id, null)}
            />
          )}
        </section>
      ))}
      {item.editable && (
        <AddSection
          onAdd={(title) =>
            save(
              [...sections, { id: slugOf(title), title: title.trim(), photo: null, items: [] }],
              `${title.trim()} added.`,
            )
          }
        />
      )}
      {count > 0 && (
        <details className="mt-6 border-t border-hairline pt-3">
          <summary className="min-h-11 content-center font-semibold underline underline-offset-4">
            See the draft as guests would
          </summary>
          <div className="surface-paper mt-3 px-4 py-5 md:px-8">
            {sections.map((section) => (
              <div key={section.id} className="pt-4">
                <h3 className="type-heading">{section.title}</h3>
                <ul>
                  {section.items.map((dish) => (
                    <DishRow
                      key={dish.id}
                      dish={dish}
                      currency={branch.currency}
                      soldOut={dish.id !== null && item.data.sold_out.includes(dish.id)}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}
    </Panel>
  );
}

/** The section keeps its web address, so links to it still work after a new name. */
function SectionForm({
  section,
  photos,
  onSave,
}: {
  section: MenuSection;
  photos: StaffPhoto[];
  onSave: (change: { title: string; photo: string | null }) => Promise<void>;
}) {
  const [title, setTitle] = useState(section.title);
  const [photo, setPhoto] = useState(section.photo);
  const { run, busy, error } = useAction();
  const problem = Object.values(error?.fieldErrors ?? {})[0];
  return (
    <form
      noValidate
      aria-label={`Edit ${section.title}`}
      className="grid gap-4 border-l-3 border-charcoal bg-paper px-4 py-5"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => onSave({ title: title.trim(), photo }));
      }}
    >
      <Field id="section-title" label="Section name" error={problem}>
        <input
          {...describe("section-title", problem)}
          value={title}
          maxLength={60}
          onChange={(event) => setTitle(event.target.value)}
          className={CONTROL}
        />
      </Field>
      <PhotoSelect
        id="section-photo"
        label="Photograph beside this section"
        none="Keep the one before it"
        photos={photos}
        value={photo}
        onChange={setPhoto}
      />
      {!problem && <ErrorNote error={error} />}
      <button type="submit" disabled={busy} className="button-ember justify-self-start">
        Save section
      </button>
    </form>
  );
}

function AddSection({ onAdd }: { onAdd: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const { run, busy, error } = useAction();
  const problem = Object.values(error?.fieldErrors ?? {})[0];
  return (
    <form
      noValidate
      className="mt-6 grid items-start gap-3 sm:grid-cols-[minmax(0,20rem)_auto]"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await run(() => onAdd(title))) setTitle("");
      }}
    >
      <Field id="new-section" label="New section" error={problem}>
        <input
          id="new-section"
          value={title}
          maxLength={60}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? "new-section-error" : undefined}
          onChange={(event) => setTitle(event.target.value)}
          className={CONTROL}
        />
      </Field>
      <QuietButton type="submit" disabled={busy} className="sm:mt-7.5 sm:justify-self-start">
        Add section
      </QuietButton>
      {!problem && <ErrorNote error={error} />}
    </form>
  );
}

/** Starts from another restaurant's published menu, mostly for a new restaurant. */
function CopyMenu({ document: item }: { document: OpenDocument }) {
  const { branches, branch } = useWorkspace();
  const others = branches.filter((other) => other.location_id !== branch.location_id);
  const [from, setFrom] = useState(others[0]?.location_id ?? "");
  const { run, busy, error } = useAction();
  const [done, setDone] = useState("");
  const source = others.find((other) => other.location_id === from);
  if (!source) return null;
  return (
    <Panel title="Start from another menu">
      <p className="mt-2">
        Replaces this draft with a published menu.{" "}
        {source.currency !== branch.currency &&
          "The currency differs, so prices stay empty and choices are left out."}
      </p>
      <form
        className="mt-3 grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setDone("");
          const ok = await run(async () => {
            const documents = await listDocuments(from);
            const menu = documents.find((entry) => entry.kind === "menu");
            if (menu) await item.act((version) => copyMenu(item.id, version, menu.document_id));
          });
          if (ok) setDone(`The draft now holds the ${source.city} menu.`);
        }}
      >
        <Field id="copy-from" label="Menu to copy">
          <select
            id="copy-from"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={CONTROL}
          >
            {others.map((other) => (
              <option key={other.location_id} value={other.location_id}>
                {other.city}
              </option>
            ))}
          </select>
        </Field>
        <ErrorNote error={error} />
        <QuietButton type="submit" disabled={busy}>
          Replace the draft
        </QuietButton>
        <Saved>{done}</Saved>
      </form>
    </Panel>
  );
}
