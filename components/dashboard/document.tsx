"use client";

import { type ReactNode, useEffect, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import {
  getDocument,
  publishDocument,
  restoreDocument,
  saveDocument,
  type StaffDocument,
} from "@/lib/api/content";
import { Panel, QuietButton, Saved } from "./controls";
import { can, useWorkspace } from "./workspace";

/** One menu or website page: its draft, its published version and its history. */
export interface OpenDocument {
  id: string;
  data: StaffDocument;
  /** Rises when the draft on screen has to be replaced by the stored one. */
  copy: number;
  editable: boolean;
  busy: boolean;
  save: (content: unknown) => Promise<void>;
  act: (action: (version: number) => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
  /** Loads what changed outside the draft, such as sold-out dishes. */
  refresh: () => Promise<void>;
}

export function useDocument(id: string) {
  const { branch, change } = useWorkspace();
  const [data, setData] = useState<StaffDocument | null>(null);
  const [copy, setCopy] = useState(0);
  const { run, error, busy } = useAction();

  const load = async () => {
    setData(await getDocument(id));
    setCopy((current) => current + 1);
  };
  useEffect(() => {
    void run(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loads once for each document
  }, [id]);

  const act = async (action: (version: number) => Promise<unknown>) => {
    if (!data) return;
    const next = data.version + 1;
    await change(() => action(data.version));
    // Keep counting from our own change, so a save made elsewhere in between is never overwritten.
    setData({ ...(await getDocument(id)), version: next });
  };
  const open: OpenDocument | null = data && {
    id,
    data,
    copy,
    busy,
    editable: can(branch, "content.write"),
    act,
    save: (content) => act((version) => saveDocument(id, version, content)),
    refresh: async () => setData({ ...(await getDocument(id)), version: data.version }),
    reload: async () => void (await run(load)),
  };
  return { open, error };
}

/** Shows what guests see now, publishes the draft and brings back earlier versions. */
export function PublishPanel({
  document: item,
  problems,
  unsaved,
  children,
}: {
  document: OpenDocument;
  problems: readonly string[];
  /** Edits on screen that are not in the saved draft yet. */
  unsaved?: boolean;
  children?: ReactNode;
}) {
  const { branch } = useWorkspace();
  const { run, busy, error } = useAction();
  const [done, setDone] = useState("");
  const [asking, setAsking] = useState<number | null>(null);
  const { data } = item;
  const time = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: branch.time_zone,
  });
  const current = data.history.find((entry) => entry.number === data.published_number);
  const blocked = problems.length > 0 || unsaved || !data.changed;

  return (
    <Panel title="Publishing">
      <p className="mt-2">
        {current
          ? `Guests see version ${current.number}, published ${time.format(new Date(current.at))}.`
          : "Nothing is published yet."}
      </p>
      <p className="mt-1">
        {data.changed ? "The draft has changes that guests cannot see." : "The draft is the same."}
      </p>
      {branch.is_demo && (
        <p className="mt-1 text-stone">
          Publishing here changes only your demo, not the real public site.
        </p>
      )}
      {children}
      {item.editable ? (
        <div className="mt-4 grid justify-items-start gap-3">
          {problems.length > 0 && (
            <div>
              <p>Before you can publish:</p>
              <ul className="mt-1 list-disc pl-5">
                {problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </div>
          )}
          {unsaved && <p>Save your edits first, then publish them.</p>}
          <ErrorNote error={error} />
          {error?.code === "changed_elsewhere" && (
            <QuietButton onClick={() => void item.reload()}>Load the latest version</QuietButton>
          )}
          <button
            type="button"
            className="button-ember"
            disabled={busy || blocked}
            onClick={async () => {
              setDone("");
              const ok = await run(() => item.act((version) => publishDocument(item.id, version)));
              if (ok) setDone("Published.");
            }}
          >
            Publish the draft
          </button>
        </div>
      ) : (
        <p className="mt-3 text-stone">Your role can read this. It cannot change it.</p>
      )}
      <Saved>{done}</Saved>
      <h3 className="font-semibold">Earlier versions</h3>
      <ol className="mt-1">
        {data.history.map((entry) => (
          <li key={entry.number} className="border-t border-hairline py-2.5">
            <p>
              Version {entry.number}, {time.format(new Date(entry.at))}
              {entry.by && `, ${entry.by}`}
              {entry.restoredFrom && `. Restored from version ${entry.restoredFrom}`}
            </p>
            {item.editable && entry.number !== data.published_number && (
              <div className="flex flex-wrap items-center gap-x-4">
                {asking === entry.number ? (
                  <>
                    <p className="w-full">
                      Publish version {entry.number} again? The current draft is replaced.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      className="link min-h-11"
                      onClick={async () => {
                        setDone("");
                        const ok = await run(async () => {
                          await item.act((version) =>
                            restoreDocument(item.id, version, entry.number),
                          );
                          await item.reload();
                        });
                        setAsking(null);
                        if (ok) setDone(`Version ${entry.number} is published again.`);
                      }}
                    >
                      Publish version {entry.number}
                    </button>
                    <button type="button" className="link min-h-11" onClick={() => setAsking(null)}>
                      Keep things as they are
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="link min-h-11"
                    onClick={() => setAsking(entry.number)}
                  >
                    Restore version {entry.number}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );
}
