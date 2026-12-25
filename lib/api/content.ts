import * as z from "zod/mini";
import { call, Nothing } from "./call";
import type { Json } from "./database.types";

/** Staff calls for menus, website pages and photographs. The server repeats every rule. */

const Summary = z.object({
  document_id: z.uuid(),
  kind: z.enum(["menu", "page"]),
  key: z.string(),
  locale: z.string(),
  version: z.int(),
  published_number: z.nullable(z.int()),
  published_at: z.nullable(z.string()),
  changed: z.boolean(),
});
const History = z.object({
  number: z.int(),
  at: z.string(),
  by: z.nullable(z.string()),
  restoredFrom: z.nullable(z.int()),
});
const Document = z.object({
  version: z.int(),
  content: z.unknown(),
  published_number: z.nullable(z.int()),
  changed: z.boolean(),
  problems: z.array(z.string()),
  sold_out: z.array(z.uuid()),
  history: z.array(History),
});
const Photo = z.object({
  id: z.string(),
  alt: z.string(),
  rights_note: z.string(),
  status: z.enum(["waiting", "approved", "withdrawn"]),
  width: z.nullable(z.int()),
  height: z.nullable(z.int()),
  uploaded: z.boolean(),
});
export type DocumentSummary = z.infer<typeof Summary>;
export type StaffDocument = z.infer<typeof Document>;
export type StaffPhoto = z.infer<typeof Photo>;

export const listDocuments = (locationId: string) =>
  call((c) => c.rpc("list_documents", { p_location_id: locationId }), z.array(Summary));

export const getDocument = async (id: string) =>
  (await call((c) => c.rpc("get_document", { p_document_id: id }), z.tuple([Document])))[0];

export const saveDocument = (id: string, version: number, content: unknown) =>
  call(
    (c) =>
      c.rpc("save_document", {
        p_document_id: id,
        p_version: version,
        p_content: content as Json,
      }),
    Nothing,
  );

export const publishDocument = (id: string, version: number) =>
  call((c) => c.rpc("publish_document", { p_document_id: id, p_version: version }), z.int());

export const restoreDocument = (id: string, version: number, number: number) =>
  call(
    (c) => c.rpc("restore_document", { p_document_id: id, p_version: version, p_number: number }),
    z.int(),
  );

export const copyMenu = (id: string, version: number, from: string) =>
  call(
    (c) => c.rpc("copy_menu", { p_document_id: id, p_version: version, p_from_document_id: from }),
    Nothing,
  );

export const setSoldOut = (locationId: string, itemId: string, soldOut: boolean) =>
  call(
    (c) =>
      c.rpc("set_sold_out", {
        p_location_id: locationId,
        p_item_id: itemId,
        p_sold_out: soldOut,
      }),
    Nothing,
  );

export const listPhotos = (locationId: string) =>
  call((c) => c.rpc("list_photos", { p_location_id: locationId }), z.array(Photo));

/** Staff can also see photographs that wait for approval. Returns a data address, or null. */
export const getStaffPhoto = async (id: string) => {
  const rows = await call(
    (c) => c.rpc("get_photo", { p_photo_id: id }),
    z.array(z.object({ file: z.string() })),
  );
  return rows[0] ? `data:image/jpeg;base64,${rows[0].file}` : null;
};

export const uploadPhoto = (locationId: string, alt: string, rightsNote: string, file: string) =>
  call(
    (c) =>
      c.rpc("upload_photo", {
        p_location_id: locationId,
        p_alt: alt,
        p_rights_note: rightsNote,
        p_file: file,
      }),
    z.uuid(),
  );

export const setPhotoStatus = (locationId: string, id: string, status: "approved" | "withdrawn") =>
  call(
    (c) =>
      c.rpc("set_photo_status", { p_location_id: locationId, p_photo_id: id, p_status: status }),
    Nothing,
  );
