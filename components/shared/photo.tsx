import { isBuiltPhoto, PHOTOS, PHOTOS_READY, type PhotoId } from "@/lib/assets";
import { FALLBACK_WIDTH, PHOTO_WIDTHS } from "@/lib/photo-sizes.mjs";
import { t } from "@/lib/words";
import { UploadedPhoto } from "./uploaded-photo";

export { PhotoCaption } from "./uploaded-photo";

const folder = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/photos`;

const srcSet = (id: PhotoId) =>
  PHOTO_WIDTHS.map((width) => `${folder}/${id}-${width}.avif ${width}w`).join(", ");

/** Shows a photograph, or an openly labelled block while its file is not available. */
export function Photo({
  id,
  narrowId,
  sizes = "100vw",
  className = "",
  eager = false,
}: {
  /** A photograph of the build, such as A01, or one that staff uploaded. */
  id: string;
  /** A taller picture of the same scene for phones. Only the matching file is downloaded. */
  narrowId?: PhotoId;
  sizes?: string;
  className?: string;
  eager?: boolean;
}) {
  if (!isBuiltPhoto(id)) return <UploadedPhoto id={id} className={className} />;
  const photo = PHOTOS[id];
  if (!PHOTOS_READY) {
    return (
      <span className={`photo-pending ${className}`} data-photo-pending={id}>
        <span className="p-3 text-right text-sm">
          {t("Photo to come: {subject} ({id})", { subject: t(photo.subject), id })}
        </span>
      </span>
    );
  }
  return (
    <picture className="contents">
      {narrowId && (
        <source
          media="(max-width: 767px)"
          type="image/avif"
          srcSet={srcSet(narrowId)}
          sizes={sizes}
        />
      )}
      <source type="image/avif" srcSet={srcSet(id)} sizes={sizes} />
      <img
        src={`${folder}/${id}-${FALLBACK_WIDTH}.webp`}
        alt={t(photo.alt)}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        decoding="async"
        className={`object-cover ${photo.crop ?? ""} ${className}`}
      />
    </picture>
  );
}
