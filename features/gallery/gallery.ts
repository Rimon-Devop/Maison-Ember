import { msg } from "@/lib/words";

export const GALLERY_GROUPS = [msg("Rooms"), msg("Food"), msg("Kitchen"), msg("Details")] as const;
export type GalleryGroup = (typeof GALLERY_GROUPS)[number];

export interface GalleryItem {
  id: string;
  /** Uploaded photographs have none and appear under "Everything". */
  group?: GalleryGroup;
  /** Width divided by height, matching the shape requested in assets/IMAGE_PROMPTS.md. */
  ratio: number;
}

const WIDE = 16 / 9;
const LANDSCAPE = 3 / 2;
const PORTRAIT = 4 / 5;

/** Shape and subject of each photograph in the build. The website editor chooses the order. */
const KNOWN: readonly GalleryItem[] = [
  { id: "A01", group: "Rooms", ratio: WIDE },
  { id: "A03", group: "Kitchen", ratio: PORTRAIT },
  { id: "A09", group: "Food", ratio: PORTRAIT },
  { id: "A15", group: "Rooms", ratio: LANDSCAPE },
  { id: "A06", group: "Kitchen", ratio: LANDSCAPE },
  { id: "A04", group: "Details", ratio: PORTRAIT },
  { id: "A08", group: "Food", ratio: PORTRAIT },
  { id: "A05", group: "Rooms", ratio: WIDE },
  { id: "A07", group: "Kitchen", ratio: PORTRAIT },
  { id: "A10", group: "Food", ratio: PORTRAIT },
  { id: "A16", group: "Rooms", ratio: LANDSCAPE },
  { id: "A17", group: "Details", ratio: PORTRAIT },
  { id: "A13", group: "Food", ratio: PORTRAIT },
  { id: "A14", group: "Food", ratio: LANDSCAPE },
  { id: "A11", group: "Food", ratio: PORTRAIT },
  { id: "A12", group: "Food", ratio: PORTRAIT },
  { id: "A18", group: "Rooms", ratio: LANDSCAPE },
];

export const galleryItems = (ids: readonly string[]): GalleryItem[] =>
  ids.map((id) => KNOWN.find((item) => item.id === id) ?? { id, ratio: LANDSCAPE });
