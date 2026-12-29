import { describe, expect, it } from "vitest";
import { applyMutationToDataset } from "./data/reducer";
import { defaultCategories, writtenIn } from "./defaults";
import { categoryRenames, clashes, isAsked, isBlank, isChanged, isKept, keepName, nameAfter, nameGroups, nameRows, offerName, paymentRenames, untranslated, withAi, type NameRow } from "./translate-names";
import type { Category, Dataset, Settings } from "./types";

const cat = (name: string, subcategories: string[] = []): Category => ({ name, subcategories, icon: "Package", color: "#6b6a72", order: 0, archived: false, formerly: [], subsFormerly: {} });
const find = (rows: NameRow[], from: string) => rows.find((r) => r.from === from)!;
const type = (rows: NameRow[], from: string, to: string) => rows.map((r) => (r.from === from ? { ...r, to, edited: true } : r));
const answer = (names: Record<string, [string, Record<string, string>]>) =>
  new Map(Object.entries(names).map(([name, [to, subs]]) => [name, { name: to, subcategories: new Map(Object.entries(subs)) }]));

describe("nameRows", () => {
  it("translates ours and asks about the ones the user created", () => {
    const rows = nameRows([cat("Groceries", ["Bakery", "Junk food", "Costco run"]), cat("Our dog", ["Vet"])], ["Credit", "Nubank"], "pt");
    expect(rows.map((r) => [r.from, nameAfter(r)])).toEqual([
      ["Groceries", "Mercado"],
      ["Bakery", "Padaria"],
      ["Junk food", "Junk food"],
      ["Costco run", "Costco run"],
      ["Our dog", "Our dog"],
      ["Vet", "Vet"],
      ["Credit", "Crédito"],
      ["Nubank", "Nubank"],
    ]);
    expect(rows.filter(isAsked).map((r) => r.from)).toEqual(["Costco run", "Our dog", "Vet"]);
    expect(rows.filter(isBlank)).toHaveLength(3);
  });

  it("keeps one as it is rather than give it a name that's taken", () => {
    const rows = nameRows([cat("Groceries"), cat("Mercado"), cat("Épicerie")], [], "pt");
    expect(rows.map(nameAfter)).toEqual(["Groceries", "Mercado", "Épicerie"]);
    // two translated to the same: the first gets it
    expect(nameRows([cat("Groceries"), cat("Épicerie")], [], "pt").map(nameAfter)).toEqual(["Mercado", "Épicerie"]);
    // the same name in two categories is fine
    expect(clashes(nameRows([cat("Housing", ["Things"]), cat("Our dog", ["Things"])], ["Things"], "pt"))).toEqual([]);
  });
});

describe("clashes", () => {
  it("says when a name typed is taken", () => {
    const rows = nameRows([cat("Groceries"), cat("Our dog")], [], "pt");
    expect(clashes(rows)).toEqual([]);
    expect(clashes(type(rows, "Our dog", " mercado ")).map((r) => r.from)).toEqual(["Groceries", "Our dog"]);
  });
});

describe("with the AI", () => {
  const start = nameRows([cat("Groceries", ["Bakery", "Costco run"]), cat("Our dog", ["Vet", "Netflix"])], [], "pt");

  it("is asked only for what nothing translated, under its category", () => {
    expect(untranslated(start)).toEqual([
      { name: "Groceries", subcategories: ["Costco run"] },
      { name: "Our dog", subcategories: ["Vet", "Netflix"] },
    ]);
    expect(untranslated(type(start, "Vet", "Veterinário"))[1].subcategories).toEqual(["Netflix"]);
  });

  it("fills them in, but not over what was typed, nor our own names", () => {
    const typed = type(start, "Vet", "Doutor");
    const rows = withAi(typed, answer({ Groceries: ["Supermercado", { "Costco run": "Ida ao Costco" }], "Our dog": ["Nosso cachorro", { Vet: "Veterinário", Netflix: "Netflix" }] }));
    expect(rows.map(nameAfter)).toEqual(["Mercado", "Padaria", "Ida ao Costco", "Nosso cachorro", "Doutor", "Netflix"]);
    // the same in both languages: nothing to ask
    expect(rows.filter(isAsked).map((r) => r.from)).toEqual(["Costco run", "Our dog", "Vet"]);
    expect(rows.some(isBlank)).toBe(false);
  });

  it("doesn't give one a name that's taken", () => {
    const rows = withAi(start, answer({ "Our dog": ["Mercado", {}] }));
    expect(nameAfter(find(rows, "Our dog"))).toBe("Our dog");
    expect(nameAfter(find(rows, "Groceries"))).toBe("Mercado");
    expect(clashes(rows)).toEqual([]);
  });
});

describe("keeping a name", () => {
  const start = nameRows([cat("Groceries"), cat("Nosso cachorro", ["Vet"])], [], "pt");
  const keep = (rows: NameRow[], from: string) => rows.map((r) => (r.from === from ? keepName(r) : r));

  it("leaves it as it is, and nothing waits for it anymore", () => {
    const rows = keep(keep(start, "Nosso cachorro"), "Vet");
    expect(rows.map(nameAfter)).toEqual(["Mercado", "Nosso cachorro", "Vet"]);
    expect(rows.filter(isKept)).toHaveLength(2);
    expect(rows.some(isBlank)).toBe(false);
    expect(untranslated(rows)).toEqual([]);
    // and back
    expect(untranslated(rows.map(offerName))).toEqual(untranslated(start));
  });

  it("holds when the AI answers later, which can still be gone back to", () => {
    const rows = withAi(keep(start, "Vet"), answer({ "Nosso cachorro": ["Nosso cachorro", { Vet: "Veterinário" }] }));
    expect(nameAfter(find(rows, "Vet"))).toBe("Vet");
    expect(isKept(find(rows, "Vet"))).toBe(true);
    expect(nameAfter(offerName(find(rows, "Vet")))).toBe("Veterinário");
  });

  it("works for ours too", () => {
    const kept = keepName(find(start, "Groceries"));
    expect(isChanged(kept)).toBe(false);
    expect(nameAfter(offerName(kept))).toBe("Mercado");
  });
});

describe("nameGroups", () => {
  it("leaves out what's already in that language", () => {
    const rows = nameRows([cat("Mercado", ["Padaria"]), cat("Housing", ["Rent"])], ["Crédito"], "pt");
    expect(nameGroups(rows).map((g) => g.self?.from)).toEqual(["Housing"]);
    // in a category that's already in it, only what isn't
    expect(nameGroups(nameRows([cat("Mercado", ["Padaria", "Junk food", "Costco run"])], [], "pt"))).toMatchObject([{ self: { from: "Mercado" }, subs: [{ from: "Costco run" }] }]);
    expect(nameGroups(nameRows(defaultCategories("pt"), [], "pt"))).toEqual([]);
    expect(nameGroups(nameRows([], ["Credit"], "pt"))).toMatchObject([{ self: null, subs: [{ from: "Credit" }] }]);
  });
});

describe("saving", () => {
  const rows = nameRows([cat("Groceries", ["Bakery"]), cat("Our dog", ["Vet"])], ["Credit", "Nubank"], "pt");

  it("renames the categories as they are now, and what's in them", () => {
    // one created on another device meanwhile is left as it is
    const m = categoryRenames(rows, [cat("Groceries", ["Bakery", "New"]), cat("Our dog", ["Vet"]), cat("Later")])!;
    expect(m.renames).toEqual([{ from: "Groceries", to: "Mercado" }]);
    expect(m.subRenames).toEqual([{ category: "Groceries", from: "Bakery", to: "Padaria" }]);
    expect(m.categories.map((c) => [c.name, c.subcategories])).toEqual([["Mercado", ["Padaria", "New"]], ["Our dog", ["Vet"]], ["Later", []]]);
  });

  it("takes the payment methods' looks along, and keeps the rest of the settings as they are now", () => {
    const now = { locale: "pt", paymentMethods: ["Credit", "Nubank"], paymentStyles: { Credit: { icon: "Gift", color: "#000000" } }, formerPayments: {} } as unknown as Settings;
    const m = paymentRenames(rows, now)!;
    expect(m.paymentRenames).toEqual([{ from: "Credit", to: "Crédito" }]);
    expect(m.settings).toEqual({ locale: "pt", paymentMethods: ["Crédito", "Nubank"], paymentStyles: { Crédito: { icon: "Gift", color: "#000000" } }, formerPayments: {} });
    const ds = { settings: now, categories: [], budgets: [], moneyIn: [], transactions: [{ payment: "Credit" }, { payment: "Nubank" }], subscriptions: [], plans: [] } as unknown as Dataset;
    expect(applyMutationToDataset(ds, m).transactions.map((x) => x.payment)).toEqual(["Crédito", "Nubank"]);
  });

  it("has nothing to save when every name stays", () => {
    const kept = rows.map((r) => ({ ...r, to: "" }));
    expect(kept.some(isChanged)).toBe(false);
    expect(categoryRenames(kept, [cat("Groceries", ["Bakery"])])).toBeNull();
    expect(paymentRenames(kept, { paymentMethods: ["Credit"], paymentStyles: {} } as unknown as Settings)).toBeNull();
  });
});

describe("writtenIn", () => {
  it("finds the language the names are in", () => {
    expect(writtenIn(defaultCategories("en"), "pt")).toBe("en");
    expect(writtenIn(defaultCategories("fr"), "pt")).toBe("fr");
    // a few left over from another one
    expect(writtenIn([...defaultCategories("en"), cat("Logement")], "pt")).toBe("en");
    expect(writtenIn(defaultCategories("pt"), "pt")).toBeNull();
    expect(writtenIn([cat("Our dog")], "pt")).toBeNull();
  });
});
