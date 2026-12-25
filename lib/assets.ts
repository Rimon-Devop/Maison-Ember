/**
 * Photographs the design needs, keyed by asset register ID.
 *
 * The files are concept images kept out of this public repository until the owner confirms the
 * image service allows public use. A build made with NEXT_PUBLIC_PHOTOS=on uses local copies from
 * scripts/optimize-photos.mjs. Every other build shows a labelled space.
 */
export const PHOTOS_READY = process.env.NEXT_PUBLIC_PHOTOS === "on";

export type PhotoId = keyof typeof ALL;

export interface Photo {
  subject: string;
  alt: string;
  /** Keeps the subject in view when a layout crops the picture. */
  crop?: string;
}

const ALL = {
  A01: {
    subject: "London dining room, wide",
    alt: "The London dining room by candlelight, with the hearth burning",
    crop: "object-[72%_50%]",
  },
  A02: {
    subject: "London dining room, vertical",
    alt: "The London dining room by candlelight, with the hearth burning",
  },
  A03: {
    subject: "Chef's hands at the hearth",
    alt: "A cook turning fish over charcoal with tongs",
  },
  A04: { subject: "Table detail", alt: "A ceramic plate and folded napkin on a dark oak table" },
  A05: { subject: "Private room, table for ten", alt: "The private room set for ten guests" },
  A06: {
    subject: "Kitchen pass",
    alt: "Three finished plates on the kitchen counter",
    crop: "object-[60%_88%]",
  },
  A07: {
    subject: "Seasonal produce",
    alt: "Beetroot, leeks, mushrooms, thyme and lemons before prep",
  },
  A08: { subject: "Ember-roasted beetroot", alt: "Ember-roasted beetroot with goat cheese" },
  A09: { subject: "Wood-fired sea bass", alt: "Wood-fired sea bass with seasonal greens" },
  A10: { subject: "Dry-aged beef ribeye", alt: "Sliced ribeye with mushroom jus and ember potato" },
  A11: { subject: "Charred aubergine", alt: "Charred aubergine with tahini and pomegranate" },
  A12: {
    subject: "Dark chocolate crémeux",
    alt: "Dark chocolate crémeux with caramel and hazelnut",
  },
  A13: { subject: "Seared scallops", alt: "Seared scallops with cauliflower and chive" },
  A14: {
    subject: "Tasting course",
    alt: "Roasted celeriac with mushrooms, one course of the tasting menu",
  },
  A15: {
    subject: "Paris dining room",
    alt: "The Paris dining room, with panelled walls and stone floor",
  },
  A16: {
    subject: "Amsterdam dining room",
    alt: "The Amsterdam dining room, with brick walls and tall windows",
  },
  A17: { subject: "Entrance", alt: "A dark timber door open onto candlelit tables" },
  A18: {
    subject: "London room, from the hearth",
    alt: "The London dining room seen from the hearth",
  },
} as const satisfies Record<string, Photo>;

export const PHOTOS: Record<PhotoId, Photo> = ALL;
export const isBuiltPhoto = (id: string): id is PhotoId => id in ALL;
