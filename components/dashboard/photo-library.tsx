"use client";

import { useRef, useState } from "react";
import { Photo } from "@/components/shared/photo";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { preparePhoto } from "@/features/content/jpeg";
import { PHOTOS_READY } from "@/lib/assets";
import { getStaffPhoto, setPhotoStatus, type StaffPhoto, uploadPhoto } from "@/lib/api/content";
import { ApiError } from "@/lib/api/errors";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { photoName } from "./photo-select";
import { can, useWorkspace } from "./workspace";

const STATUS: Record<StaffPhoto["status"], string> = {
  waiting: "Waiting for an owner's approval",
  approved: "Approved",
  withdrawn: "Withdrawn",
};

/** The register of photographs: what each shows, who allowed its use and whether it may be shown. */
export function PhotoLibrary({ photos }: { photos: StaffPhoto[] }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [done, setDone] = useState("");
  const isOwner = branch.role === "owner";
  return (
    <Panel title="Photographs">
      <p className="mt-1 max-w-[65ch] text-stone">
        Only approved photographs can be placed on the site. An owner approves each one after
        checking the permission to use it.
      </p>
      <ErrorNote error={error} />
      <Saved>{done}</Saved>
      <details>
        <summary className="min-h-11 content-center font-semibold underline underline-offset-4">
          Show all {photos.length} photographs
        </summary>
        <ul className="mt-2">
          {photos.map((photo) => (
            <li
              key={photo.id}
              className="grid gap-x-5 gap-y-2 border-t border-hairline py-3 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="h-20 w-28 overflow-hidden empty:hidden">
                {photo.uploaded ? (
                  <Uploaded photo={photo} />
                ) : (
                  PHOTOS_READY && <Photo id={photo.id} sizes="7rem" className="h-20 w-28" />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-semibold">{photoName(photo)}</p>
                <p>{STATUS[photo.status]}</p>
                <p className="text-stone">{photo.rights_note}</p>
              </div>
              {isOwner && (
                <QuietButton
                  disabled={busy}
                  onClick={async () => {
                    const next = photo.status === "approved" ? "withdrawn" : "approved";
                    setDone("");
                    const ok = await run(() =>
                      change(() => setPhotoStatus(branch.location_id, photo.id, next)),
                    );
                    if (ok) setDone(`${photoName(photo)}: ${next}.`);
                  }}
                >
                  {photo.status === "approved" ? "Withdraw" : "Approve"}
                  <span className="sr-only"> {photoName(photo)}</span>
                </QuietButton>
              )}
            </li>
          ))}
        </ul>
      </details>
      {can(branch, "content.write") && <Upload />}
    </Panel>
  );
}

function Uploaded({ photo }: { photo: StaffPhoto }) {
  const { data } = useLoad(photo.id, () => getStaffPhoto(photo.id));
  if (!data) return null;
  // eslint-disable-next-line @next/next/no-img-element -- the file comes from the database as data
  return <img src={data} alt={photo.alt} className="h-20 w-28 object-cover" />;
}

function Upload() {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [done, setDone] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const errors = error?.fieldErrors ?? {};
  if (branch.is_demo) {
    return (
      <p className="mt-4 border-t border-hairline pt-3 text-stone">
        Uploading is switched off in demos, so nobody can place their own pictures on this server.
      </p>
    );
  }
  return (
    <form
      ref={form}
      noValidate
      aria-label="Upload a photograph"
      className="mt-4 grid gap-4 border-t border-hairline pt-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setDone(false);
        const ok = await run(async () => {
          const file = data.get("file");
          const picture = file instanceof File && file.size > 0 ? await preparePhoto(file) : null;
          if (!picture) {
            throw new ApiError("invalid", "Check the highlighted fields.", undefined, {
              file: "Choose a picture file, such as a JPEG or PNG.",
            });
          }
          await change(() =>
            uploadPhoto(
              branch.location_id,
              String(data.get("alt")),
              String(data.get("rights")),
              picture,
            ),
          );
        });
        if (ok) {
          setDone(true);
          form.current?.reset();
        }
      }}
    >
      <h3 className="font-semibold">Upload a photograph</h3>
      <Field
        id="photo-file"
        label="Picture"
        help="It is made smaller here first, and details such as place and camera are removed."
        error={errors.file}
      >
        <input
          {...describe("photo-file", errors.file, true)}
          type="file"
          name="file"
          accept="image/jpeg,image/png,image/webp"
          className={CONTROL}
        />
      </Field>
      <Field id="photo-alt" label="What it shows" error={errors.alt}>
        <input
          {...describe("photo-alt", errors.alt)}
          name="alt"
          maxLength={200}
          className={CONTROL}
        />
      </Field>
      <Field
        id="photo-rights"
        label="Who made it and who allowed its use"
        error={errors.rightsNote}
      >
        <input
          {...describe("photo-rights", errors.rightsNote)}
          name="rights"
          maxLength={300}
          className={CONTROL}
        />
      </Field>
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      <div className="flex flex-wrap items-center gap-x-5">
        <QuietButton type="submit" disabled={busy}>
          Upload
        </QuietButton>
        <Saved>{done && "Uploaded. An owner has to approve it."}</Saved>
      </div>
    </form>
  );
}
