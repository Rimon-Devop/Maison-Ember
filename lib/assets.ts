/**
 * Photographs the design needs, keyed by asset register ID.
 * `src` stays empty until the register records rights and owner approval for the file.
 */
export type PhotoId = "A01" | "A02" | "A03" | "A04" | "A05" | "A08" | "A09" | "A12" | "A15" | "A16";

export interface Photo {
  subject: string;
  alt: string;
  src?: string;
}

export const PHOTOS: Record<PhotoId, Photo> = {
  A01: { subject: "London dining room, wide", alt: "The London dining room in early evening" },
  A02: { subject: "London dining room, vertical", alt: "The London dining room in early evening" },
  A03: { subject: "Chef's hands at the hearth", alt: "A chef working at the open hearth" },
  A04: { subject: "Table detail", alt: "Ceramic plates and linen on a dark oak table" },
  A05: { subject: "Private room, table for ten", alt: "The private room set for ten guests" },
  A08: { subject: "Ember-roasted beetroot", alt: "Ember-roasted beetroot with goat cheese" },
  A09: { subject: "Wood-fired sea bass", alt: "Wood-fired sea bass with seasonal greens" },
  A12: { subject: "Dark chocolate crémeux", alt: "Dark chocolate crémeux with hazelnut" },
  A15: { subject: "Paris dining room", alt: "The Paris dining room" },
  A16: { subject: "Amsterdam dining room", alt: "The Amsterdam dining room" },
};
