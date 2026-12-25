"use client";

import { Photo } from "@/components/shared/photo";
import { isBuiltPhoto, PHOTOS, PHOTOS_READY } from "@/lib/assets";
import type { StaffPhoto } from "@/lib/api/content";
import { CONTROL, describe, Field } from "./controls";

export const photoName = (photo: StaffPhoto) =>
  isBuiltPhoto(photo.id) ? PHOTOS[photo.id].subject : photo.alt;

/** Only approved photographs can be chosen. There is no free text, so no outside address either. */
export function PhotoSelect({
  id,
  label,
  photos,
  value,
  onChange,
  error,
  none,
}: {
  id: string;
  label: string;
  photos: readonly StaffPhoto[];
  value: string | null;
  onChange: (value: string | null) => void;
  error?: string;
  /** Text of the empty choice. Without it a photograph is required. */
  none?: string;
}) {
  const known = photos.some((photo) => photo.id === value && photo.status === "approved");
  // A build without photographs has nothing to preview.
  const shown = known && value !== null && (PHOTOS_READY || !isBuiltPhoto(value));
  return (
    <div className={shown ? "grid grid-cols-[6rem_minmax(0,1fr)] items-end gap-3" : ""}>
      {shown && <Photo id={value} sizes="6rem" className="h-20 w-24" />}
      <Field id={id} label={label} error={error}>
        <select
          {...describe(id, error)}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
          className={CONTROL}
        >
          {none && <option value="">{none}</option>}
          {!none && !known && <option value={value ?? ""}>Choose a photograph</option>}
          {photos
            .filter((photo) => photo.status === "approved")
            .map((photo) => (
              <option key={photo.id} value={photo.id}>
                {photoName(photo)}
              </option>
            ))}
        </select>
      </Field>
    </div>
  );
}
