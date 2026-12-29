import { describe, expect, it, vi } from "vitest";
import { buildDemoDataset } from "../demo";
import type { Mutation, Transaction } from "../types";
import { ApiError } from "./api-error";
import { createOutbox, OUTBOX_KEY, type Held } from "./outbox";

const ME = "me";
const base = buildDemoDataset("en", "2026-12-21");
const tx = (id: string, amount = 10): Transaction => ({ ...base.transactions[0], id, amount, group: "", billId: "" });
const add = (id: string, amount?: number): Mutation => ({ op: "addTransaction", tx: tx(id, amount) });
const offline = () => new TypeError("Failed to fetch");
const idOf = (m: Mutation) => (m.op === "addTransaction" ? m.tx.id : m.op);

function memory(full = false) {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error("QuotaExceededError");
      kept.set(k, v);
    },
    removeItem: (k: string) => void kept.delete(k),
  };
}

/** A box, the server it talks to (`answer` decides what each change gets) and what it reported */
function setup({ storage = memory(), answer = (() => undefined) as (m: Mutation) => unknown } = {}) {
  const server = { sent: [] as string[], answer, requests: [] as string[][] };
  const held: number[] = [];
  const gone: number[] = [];
  const refused: Held[] = [];
  const box = createOutbox({
    storage: () => storage,
    // one after another, up to the first that can't be: like the real one, which says how many are in either way
    send: vi.fn(async (ms: Mutation[]) => {
      server.requests.push(ms.map(idOf));
      let done = 0;
      for (const m of ms) {
        const err = server.answer(m);
        if (err instanceof ApiError) throw new ApiError(err.status, err.message, err.code, err.problem, done);
        if (err) throw err;
        server.sent.push(idOf(m));
        done++;
      }
      return { syncedAt: "now", done };
    }),
    alone: (fn) => fn(),
    onHeld: (n) => held.push(n),
    onSent: (n) => gone.push(n),
    onRefused: (h) => refused.push(h),
  });
  return { box, server, storage, held, gone, refused };
}

describe("outbox", () => {
  it("sends a change right away, with what goes along with it, and keeps nothing", async () => {
    const { box, server, storage, held } = setup();
    expect(await box.push(ME, [add("a"), add("b")])).toEqual({ syncedAt: "now" });
    expect(server.sent).toEqual(["a", "b"]);
    expect(storage.kept.has(OUTBOX_KEY)).toBe(false);
    expect(held).toEqual([]);
  });

  it("keeps the order they were made in, even all at once", async () => {
    const { box, server } = setup();
    await Promise.all([box.push(ME, [add("a")]), box.push(ME, [add("b")]), box.push(ME, [add("c")])]);
    expect(server.sent).toEqual(["a", "b", "c"]);
  });

  it("keeps changes made without a signal, and a later launch sends them", async () => {
    const storage = memory();
    const first = setup({ storage, answer: offline });
    expect(await first.box.push(ME, [add("a")])).toEqual({ kept: true });
    expect(await first.box.push(ME, [add("b")])).toEqual({ kept: true });
    expect(first.held.at(-1)).toBe(2);

    const later = setup({ storage });
    await later.box.start(ME);
    expect(later.server.sent).toEqual(["a", "b"]);
    expect(later.gone).toEqual([2]);
    expect(later.held.at(-1)).toBe(0);
    expect(storage.kept.has(OUTBOX_KEY)).toBe(false);
  });

  it("goes on from the part that didn't get through", async () => {
    const { box, server } = setup();
    let down = true;
    server.answer = (m) => (idOf(m) === "b" && down ? new ApiError(503, "") : undefined);
    await box.push(ME, [add("a"), add("b")]);
    down = false;
    await box.flush(ME);
    expect(server.sent).toEqual(["a", "b"]);
  });

  it("sends what waited several at a time, in order, and what's too big or renames on its own", async () => {
    const { box, server, gone, held } = setup({ answer: offline });
    const rename: Mutation = { op: "saveCategories", categories: base.categories, renames: [{ from: "Groceries", to: "Food" }] };
    const big: Mutation = { op: "addTransactions", txs: Array.from({ length: 700 }, (_, i) => tx(`big${i}`)) };
    const many = Array.from({ length: 30 }, (_, i) => `t${i}`);
    for (const id of many) await box.push(ME, [add(id)]);
    await box.push(ME, [add("x"), add("y")]);
    for (const m of [rename, add("z"), big, add("last")]) await box.push(ME, [m]);

    server.answer = () => undefined;
    server.requests = [];
    await box.flush(ME);
    expect(server.requests).toEqual([many.slice(0, 25), [...many.slice(25), "x", "y"], ["saveCategories"], ["z"], ["addTransactions"], ["last"]]);
    expect(gone).toEqual([35]);
    expect(held.at(-1)).toBe(0);
    expect(box.pending(ME)).toEqual([]);
  });

  it("crosses out only what's in when the rest has to wait, or the server left some for later", async () => {
    const { box, server, held } = setup({ answer: offline });
    for (const id of ["a", "b", "c"]) await box.push(ME, [add(id), add(`${id}2`)]);
    server.answer = (m) => (idOf(m) === "b2" ? new ApiError(429, "") : undefined);
    await box.flush(ME);
    expect(server.sent).toEqual(["a", "a2", "b"]);
    expect(box.pending(ME).map((h) => h.ms.map(idOf))).toEqual([["b2"], ["c", "c2"]]);
    expect(held.at(-1)).toBe(2);

    server.answer = () => undefined;
    await box.flush(ME);
    expect(server.sent).toEqual(["a", "a2", "b", "b2", "c", "c2"]);
  });

  it("one that can never be accepted among several that waited is the only one given up", async () => {
    const { box, server, refused, gone } = setup({ answer: offline });
    for (const id of ["a", "bad", "c"]) await box.push(ME, [add(id)]);
    server.answer = (m) => (idOf(m) === "bad" ? new ApiError(400, "Invalid data", "invalid") : undefined);
    await box.flush(ME);
    expect(server.sent).toEqual(["a", "c"]);
    expect(refused.map((h) => idOf(h.ms[0]))).toEqual(["bad"]);
    expect(gone).toEqual([2]);
  });

  it("hands a refused change back to its form, and carries on with the rest", async () => {
    const { box, server, refused } = setup();
    server.answer = (m) => (idOf(m) === "bad" ? new ApiError(403, "Drive is full", "storage") : undefined);
    const bad = box.push(ME, [add("bad")]);
    const good = box.push(ME, [add("good")]);
    await expect(bad).rejects.toThrow("Drive is full");
    await good;
    expect(server.sent).toEqual(["good"]);
    expect(box.pending(ME)).toEqual([]);
    expect(refused).toEqual([]);
  });

  it.each([401, 409, 429, 502, 504])("waits after a %i: it can still go later", async (status) => {
    const { box } = setup({ answer: () => new ApiError(status, "") });
    expect(await box.push(ME, [add("a")])).toEqual({ kept: true });
    expect(box.pending(ME)).toHaveLength(1);
  });

  it("gives up a change that waited only when it can never be accepted", async () => {
    const { box, server, refused, gone, held } = setup({ answer: offline });
    await box.push(ME, [add("a")]);
    await box.push(ME, [add("b")]);
    server.answer = () => new ApiError(403, "Drive is full", "storage");
    await box.flush(ME);
    expect(box.pending(ME)).toHaveLength(2);
    server.answer = (m) => (idOf(m) === "a" ? new ApiError(400, "Invalid data", "invalid") : undefined);
    await box.flush(ME);
    expect(refused.map((h) => idOf(h.ms[0]))).toEqual(["a"]);
    expect(server.sent).toEqual(["b"]);
    // two waited, but only one was sent
    expect(gone).toEqual([1]);
    expect(held.at(-1)).toBe(0);
  });

  it("keeps what waited while the spreadsheet is put back as it was", async () => {
    const { box, server, refused, gone } = setup({ answer: offline });
    await box.push(ME, [add("a")]);
    server.answer = () => new ApiError(400, "Unable to parse range", "sheet");
    await box.flush(ME);
    expect(box.pending(ME)).toHaveLength(1);
    expect([refused, gone]).toEqual([[], []]);
    server.answer = () => undefined;
    await box.flush(ME);
    expect(server.sent).toEqual(["a"]);
    expect(gone).toEqual([1]);
  });

  it("says nothing was sent when the only one that waited was refused", async () => {
    const { box, server, gone, held } = setup({ answer: offline });
    await box.push(ME, [add("a")]);
    server.answer = () => new ApiError(400, "Invalid data", "invalid");
    await box.flush(ME);
    expect(gone).toEqual([]);
    expect(held.at(-1)).toBe(0);
  });

  it("never sends one person's changes as another", async () => {
    const { box, server } = setup({ answer: offline });
    await box.push(ME, [add("mine")]);
    server.answer = () => undefined;
    await box.start("someone else");
    expect(server.sent).toEqual([]);
    expect(box.pending(ME)).toHaveLength(1);
  });

  it("sends directly when the browser has no room, and says so when that fails", async () => {
    const { box, server } = setup({ storage: memory(true) });
    expect(await box.push(ME, [add("a")])).toEqual({ syncedAt: "now" });
    server.answer = offline;
    await expect(box.push(ME, [add("b")])).rejects.toThrow("Failed to fetch");
  });

  it("restores a backup now or not at all", async () => {
    const { box } = setup({ answer: offline });
    await expect(box.push(ME, [{ op: "replaceAll", data: base }])).rejects.toThrow("Failed to fetch");
    expect(box.pending(ME)).toEqual([]);
  });

  it("shows what's waiting on top of what the sheet says", async () => {
    const { box } = setup({ answer: offline });
    await box.push(ME, [add("mine", 42)]);
    const ds = await box.load(ME, async () => base);
    expect(ds.transactions.find((t) => t.id === "mine")?.amount).toBe(42);
    expect(box.over(base, "someone else")).toBe(base);
  });

  it("reads the sheet again when a change went through meanwhile", async () => {
    const { box } = setup();
    const read = vi.fn(async () => {
      if (read.mock.calls.length === 1) await box.push(ME, [add("mine")]);
      return base;
    });
    await box.load(ME, read);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("forgets on signing out", async () => {
    const { box, held } = setup({ answer: offline });
    await box.push(ME, [add("a")]);
    box.forget(ME);
    expect(box.pending(ME)).toEqual([]);
    expect(held.at(-1)).toBe(0);
  });
});
