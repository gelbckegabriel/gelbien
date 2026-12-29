/**
 * How this browser's copy of the sheet is written down (see providers.tsx), to take as little room as it can: Safari
 * gives a site 5 MB, and once that's full the copy stays as it was, without a word. Two things made it big. Every expense
 * had the names of its eighteen fields, longer than what's in them. And one character past the first 256 (a long dash is
 * enough) has the browser keep the whole text at two bytes each.
 */
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import type { Dataset } from "../types";

/** Records with their fields' names said once */
interface Packed {
  keys: string[];
  rows: unknown[][];
}

type Written = Omit<Dataset, "transactions"> & { transactions: Dataset["transactions"] | Packed };

function pack(list: object[]): Packed {
  const keys = [...new Set(list.flatMap((x) => Object.keys(x)))];
  return { keys, rows: list.map((x) => keys.map((k) => (x as Record<string, unknown>)[k])) };
}

/** (A field one of them didn't have was written as null, which no expense has: it's left out, for upgradeDataset to fill in.) */
const unpack = ({ keys, rows }: Packed) => rows.map((row) => Object.fromEntries(keys.flatMap((k, i) => (row[i] === null ? [] : [[k, row[i]]])))) as unknown as Dataset["transactions"];

/** The copy, as text */
export function toCacheText(client: PersistedClient): string {
  const queries = client.clientState.queries.map((q) => {
    const data = q.state.data as Dataset | undefined;
    return q.queryKey[0] === "dataset" && data ? { ...q, state: { ...q.state, data: { ...data, transactions: pack(data.transactions) } satisfies Written } } : q;
  });
  const text = JSON.stringify({ ...client, clientState: { ...client.clientState, queries } });
  return text.replace(/[^\u0000-\u00ff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Its expenses back as they were. A copy from before they were packed has them that way already. */
export function unpacked(stored: unknown): Dataset {
  const data = stored as Written;
  return { ...data, transactions: Array.isArray(data.transactions) ? data.transactions : unpack(data.transactions) };
}
