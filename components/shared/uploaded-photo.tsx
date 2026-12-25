"use client";

import { useEffect, useState } from "react";
import { isBuiltPhoto, PHOTOS } from "@/lib/assets";
import { loadPhoto, type UploadedPhoto as Loaded } from "@/lib/api/public-documents";

function useUpload(id: string) {
  const [photo, setPhoto] = useState<Loaded | null>(null);
  useEffect(() => {
    if (isBuiltPhoto(id)) return;
    let current = true;
    loadPhoto(id).then(
      (value) => current && setPhoto(value),
      // The empty space stays. A missing picture must not break the page.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [id]);
  return photo;
}

export function UploadedPhoto({ id, className }: { id: string; className: string }) {
  const photo = useUpload(id);
  if (!photo) return <span className={`photo-pending ${className}`} data-photo-pending={id} />;
  // eslint-disable-next-line @next/next/no-img-element -- the file comes from the database as data
  return <img src={photo.source} alt={photo.alt} className={`object-cover ${className}`} />;
}

export function PhotoCaption({ id }: { id: string }) {
  const upload = useUpload(id);
  if (!isBuiltPhoto(id)) return <>{upload?.alt}</>;
  return (
    <>
      {PHOTOS[id].alt}. <span className="text-ash">Concept imagery.</span>
    </>
  );
}
