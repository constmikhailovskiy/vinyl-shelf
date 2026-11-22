import { z } from "zod";
import type { SyncDoc } from "./merge";

/** The synced copy couldn't be read: not gzip, not JSON, or not the shape of a shelf and wishlist. */
export class SyncFormatError extends Error {}

// What a record must have to be trusted onto a shelf; other fields (ids, original year, wishedAt) are kept as they are.
const Record_ = z.looseObject({
  id: z.string().max(80),
  artist: z.string().max(300),
  title: z.string().max(300),
  year: z.number().int().nullable(),
  labels: z.array(z.string()),
  catalogNos: z.array(z.string()),
  format: z.string(),
  discs: z.number().int(),
  dateAdded: z.string().nullable(),
});
const Doc = z.object({ v: z.literal(1), shelf: z.array(Record_), wishlist: z.array(Record_.extend({ wishedAt: z.string() })) });

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Within the limits every device checks on reading, so one odd record (a very long title) can't block sync. */
const clip = (v: unknown) => (typeof v === "string" && v.length > 300 ? v.slice(0, 300) : v);
const fit = <T extends { artist: string; title: string }>(a: T): T => ({ ...a, artist: clip(a.artist), title: clip(a.title) }) as T;

/** The document as sent: JSON `{ v: 1, shelf, wishlist }`, gzipped in the browser, as base64 text. */
export async function encodeDoc(doc: SyncDoc): Promise<string> {
  const json = new Response(JSON.stringify({ v: 1, shelf: doc.shelf.map(fit), wishlist: doc.wishlist.map(fit) })).body!;
  const gz = await new Response(json.pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  return toBase64(new Uint8Array(gz));
}

/** The reverse of encodeDoc; throws SyncFormatError for anything that isn't a valid copy. */
export async function decodeDoc(text: string): Promise<SyncDoc> {
  try {
    const stream = new Response(fromBase64(text)).body!.pipeThrough(new DecompressionStream("gzip"));
    const parsed = Doc.safeParse(JSON.parse(await new Response(stream).text()));
    if (!parsed.success) throw new SyncFormatError("not a shelf");
    return { shelf: parsed.data.shelf, wishlist: parsed.data.wishlist } as unknown as SyncDoc;
  } catch (e) {
    throw e instanceof SyncFormatError ? e : new SyncFormatError(String(e));
  }
}
