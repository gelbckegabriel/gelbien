import { expect, it } from "vitest";
import { toCsv, type CsvRow } from "./csv";

it("opens in Excel with its accents, and keeps commas, quotes and line breaks in their cell", () => {
  const row = { date: "2026-12-29", amount: 12.5, category: "Alimentação", subcategory: "", description: 'Pão, "francês"', merchant: "A\nB", payment: "", type: "variable", priority: "essential", recurring: false, notes: "", receiptUrl: "" } as CsvRow;
  const file = toCsv([row]);
  expect(file.startsWith("\ufeffdate,amount,category,")).toBe(true);
  expect(file).toContain('2026-12-29,12.5,Alimentação,,"Pão, ""francês""","A\nB",');
});
