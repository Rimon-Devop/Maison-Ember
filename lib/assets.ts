/**
 * Photographs the design needs, keyed by asset register ID.
 * `src` stays empty until the register records rights and owner approval for the file.
 */
export type PhotoId = keyof typeof ALL;

export interface Photo {
  subject: string;
  alt: string;
  src?: string;
}

const ALL = {
  A01: { subject: "London dining room, wide", alt: "The London dining room in early evening" },
  A02: { subject: "London dining room, vertical", alt: "The London dining room in early evening" },
  A03: { subject: "Chef's hands at the hearth", alt: "A chef working at the open hearth" },
  A04: { subject: "Table detail", alt: "Ceramic plates and linen on a dark oak table" },
  A05: { subject: "Private room, table for ten", alt: "The private room set for ten guests" },
  A06: { subject: "Kitchen pass", alt: "Finished plates on the kitchen pass" },
  A07: { subject: "Seasonal produce", alt: "Beetroot, mushrooms, leeks and lemons before prep" },
  A08: { subject: "Ember-roasted beetroot", alt: "Ember-roasted beetroot with goat cheese" },
  A09: { subject: "Wood-fired sea bass", alt: "Wood-fired sea bass with seasonal greens" },
  A10: { subject: "Dry-aged beef ribeye", alt: "Sliced ribeye with mushroom jus and ember potato" },
  A11: { subject: "Charred aubergine", alt: "Charred aubergine with tahini and pomegranate" },
  A12: { subject: "Dark chocolate crémeux", alt: "Dark chocolate crémeux with hazelnut" },
  A13: { subject: "Seared scallops", alt: "Seared scallops with cauliflower and chive" },
  A14: { subject: "Tasting course", alt: "One course of the tasting menu" },
  A15: { subject: "Paris dining room", alt: "The Paris dining room" },
  A16: { subject: "Amsterdam dining room", alt: "The Amsterdam dining room" },
  A17: { subject: "Entrance", alt: "A dark timber door with a long bronze handle" },
  A18: {
    subject: "London room, from the hearth",
    alt: "The London dining room seen from the hearth",
  },
} as const satisfies Record<string, Photo>;

export const PHOTOS: Record<PhotoId, Photo> = ALL;
