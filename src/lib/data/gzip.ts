/**
 * Everything there is goes in one piece: the whole sheet to the browser, and back when a backup is restored. Vercel takes
 * and gives at most 4.5 MB (what's streamed can be longer), which is some 11,000 expenses written out. They repeat
 * themselves so much that zipped they're a tenth of that, or less. Used on both sides.
 *
 * It's unzipped here too, not by the browser: Next takes the Content-Encoding off what a route answers (send-response.js),
 * and zips it once more by itself where it's the one serving.
 */

/** Says that what comes with it is zipped; on a request without a body, that the answer can be */
export const ZIPPED = "x-gelbien-zipped";
/** A reply that's zipped isn't JSON to anyone in between */
export const ZIP_TYPE = "application/octet-stream";
export const canUnzip = () => typeof DecompressionStream !== "undefined";
/** Under this many characters a request goes as it is */
const SMALL = 1_000_000;

export const gzip = (text: string): ReadableStream<Uint8Array<ArrayBuffer>> => new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));

/** What to send `value` with: as JSON, zipped when it's long */
export async function jsonRequest(value: unknown): Promise<{ body: BodyInit; headers: Record<string, string> }> {
  const text = JSON.stringify(value);
  const headers = { "Content-Type": "application/json" };
  if (text.length < SMALL || typeof CompressionStream === "undefined") return { body: text, headers };
  return { body: await new Response(gzip(text)).blob(), headers: { ...headers, [ZIPPED]: "1" } };
}

/** All that comes in a body; null once it's more than `most` bytes, and the rest isn't read. */
export async function upTo(body: ReadableStream<Uint8Array<ArrayBuffer>>, most: number): Promise<Blob | null> {
  const reader = body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts);
    size += value.byteLength;
    if (size > most) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
}

/** The text in a zipped body; null when it's more than `most` bytes, which nobody's expenses are: a small file can be made to unzip into anything. */
export async function gunzip(body: ReadableStream<Uint8Array<ArrayBuffer>>, most: number): Promise<string | null> {
  const all = await upTo(body.pipeThrough(new DecompressionStream("gzip")), most);
  return all && all.text();
}

/** What an answer brought, zipped or not. Throws when it was cut short, or isn't one of ours. */
export async function jsonIn(res: Response): Promise<unknown> {
  return res.headers.get(ZIPPED) === "1" && res.body ? JSON.parse((await gunzip(res.body, Infinity))!) : res.json();
}
