import { describe, expect, it } from "vitest";
import { buildDemoDataset } from "./demo";
import { entryPrefill, matchPayment, readEntryLink, shopName } from "./entry-link";

const ds = buildDemoDataset("en", "2026-12-21");
const open = (address: string) => {
  const at = address.indexOf("#");
  const q = address.indexOf("?");
  const hash = at < 0 ? "" : address.slice(at);
  const search = q < 0 || (at >= 0 && q > at) ? "" : address.slice(q, at < 0 ? undefined : at);
  return entryPrefill(readEntryLink(search, hash), ds, address);
};

describe("readEntryLink", () => {
  it("reads what comes after # or ?, encoded or not", () => {
    expect(readEntryLink("", "#amount=12.50&merchant=Tim%20Hortons")).toEqual({ amount: "12.50", merchant: "Tim Hortons" });
    expect(readEntryLink("?amount=12.50&merchant=Tim+Hortons", "")).toEqual({ amount: "12.50", merchant: "Tim Hortons" });
    expect(readEntryLink("", "#merchant=Tim%2520Hortons")).toEqual({ merchant: "Tim Hortons" });
  });

  it("keeps an & or # that belongs to a name", () => {
    expect(readEntryLink("", "#amount=8&merchant=A&W #123")).toEqual({ amount: "8", merchant: "A&W #123" });
    expect(readEntryLink("?amount=8&merchant=A&W ", "#123")).toEqual({ amount: "8", merchant: "A&W #123" });
    expect(readEntryLink("", "#merchant=100% Pure&amount=5")).toEqual({ merchant: "100% Pure", amount: "5" });
  });

  it("reads parameters that were encoded all together", () => {
    const text = "amount=CA$12.50&card=TD Visa&merchant=A&W #123";
    expect(readEntryLink("", `#${encodeURIComponent(text)}`)).toEqual({ amount: "CA$12.50", card: "TD Visa", merchant: "A&W #123" });
    expect(readEntryLink("", `#${encodeURIComponent(encodeURIComponent(text))}`)).toEqual({ amount: "CA$12.50", card: "TD Visa", merchant: "A&W #123" });
    expect(readEntryLink("", `#${encodeURIComponent("text=You spent $5.00 at Bar & Co\nReply STOP")}`)).toEqual({ text: "You spent $5.00 at Bar & Co\nReply STOP" });
  });

  it("is empty when nothing came through", () => {
    expect(readEntryLink("", "")).toEqual({});
    expect(readEntryLink("", "#amount=&merchant=")).toEqual({});
  });
});

describe("amounts", () => {
  it.each([
    ["12.50", "12.5"],
    ["$12.50", "12.5"],
    ["CA$1,234.56", "1234.56"],
    ["12,50 $", "12.5"],
    ["1 234,56 $", "1234.56"],
    ["R$ 1.234,56", "1234.56"],
    ["Fr. 9.90", "9.9"],
    ["-7", "7"],
    ["", ""],
    ["0", ""],
  ])("%s", (typed, amount) => {
    expect(open(`/add#merchant=x&amount=${encodeURIComponent(typed)}`)?.amount).toBe(amount);
  });
});

describe("a bank's message", () => {
  it.each([
    ["You spent $12.50 at NOODLE BAR #22 on Dec 3.", "12.5", "Noodle Bar"],
    ["Purchase of $48.10 at TIM HORTONS #1234 with Visa ending 4821", "48.1", "Tim Hortons"],
    ["Compra de R$ 35,90 em PADARIA REAL com o cartão final 1234", "35.9", "Padaria Real"],
    ["Achat de 21,40 $ chez Metro Plus.", "21.4", "Metro Plus"],
    ["Card 4821 was used at 10:42", "", ""],
  ])("%s", (text, amount, merchant) => {
    const got = open(`/add#text=${encodeURIComponent(text)}`);
    expect([got?.amount ?? "", got?.merchant ?? ""]).toEqual([amount, merchant]);
  });
});

describe("shopName", () => {
  const known = ["Tim Hortons", "Costco", "Costco Gas", "A&W", "7-Eleven"];
  it.each([
    ["TIM HORTONS #1234", "Tim Hortons"],
    ["COSTCO GAS W543 CALGARY", "Costco Gas"],
    ["COSTCOVILLE", "Costcoville"],
    ["7-ELEVEN 33012", "7-Eleven"],
    ["A&W", "A&W"],
    ["SQ *PHIL & SEBASTIAN", "Phil & Sebastian"],
    ["Café Zoë", "Café Zoë"],
    ["IKEA", "IKEA"],
    [" ", ""],
  ])("%s → %s", (raw, name) => expect(shopName(raw, known)).toBe(name));
});

describe("matchPayment", () => {
  const methods = ["Visa Scotia", "Visa TD", "Debit Scotia", "Cash"];
  it("takes a card only when there's no doubt which one it is", () => {
    expect(matchPayment("Visa TD", methods)).toBe("Visa TD");
    expect(matchPayment("TD Cash Back Visa Card", ["Visa", "Debit"])).toBe("Visa");
    expect(matchPayment("Scotia Momentum Visa", methods)).toBe("Visa Scotia");
    expect(matchPayment("Visa Infinite", methods)).toBe("");
    expect(matchPayment("Amex", methods)).toBe("");
  });
});

describe("entryPrefill", () => {
  it("is a plain new entry when the link says nothing", () => {
    expect(open("/add")).toBeNull();
    expect(open("/add#amount=0&merchant=%20")).toBeNull();
  });
  it("keeps the day it's given, and money in", () => {
    expect(open("/add#amount=5&date=2026-12-03T10:00:00-07:00")?.date).toBe("2026-12-03");
    expect(open("/add?in=1")).toMatchObject({ moneyIn: true, amount: "" });
  });
});
