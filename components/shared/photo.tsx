import { PHOTOS, type PhotoId } from "@/lib/assets";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Shows an approved photograph, or an openly labelled block while it is missing. */
export function Photo({
  id,
  className = "",
  eager = false,
}: {
  id: PhotoId;
  className?: string;
  eager?: boolean;
}) {
  const photo = PHOTOS[id];
  if (photo.src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static export has no image optimizer
      <img
        src={`${basePath}${photo.src}`}
        alt={photo.alt}
        loading={eager ? "eager" : "lazy"}
        className={`object-cover ${className}`}
      />
    );
  }
  return (
    <span className={`photo-pending ${className}`} data-photo-pending={id}>
      <span className="p-3 text-right text-sm">
        Photo to come: {photo.subject} ({id})
      </span>
    </span>
  );
}
