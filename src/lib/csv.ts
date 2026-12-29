import type { MoneyIn, Transaction } from "./types";

/** A value as a cell, in quotes when it has a comma, a quote or a line break in it */
export function csvCell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A line of the file: an expense, or money in written as one */
export type CsvRow = Pick<Transaction, "id" | "date" | "amount" | "category" | "subcategory" | "description" | "merchant" | "payment" | "priority" | "recurring" | "notes" | "receiptUrl"> & { type: string };

/** Money in, in the same columns: where it came from is its merchant, its kind the subcategory, and `category` says what it is */
export const moneyInRow = (m: MoneyIn, category: string, kind: string): CsvRow => ({ id: m.id, date: m.date, amount: m.amount, category, subcategory: kind, description: m.description, merchant: m.from, payment: "", type: "in", priority: "" as Transaction["priority"], recurring: false, notes: m.notes, receiptUrl: "" });

/** Without it Excel takes the file for one in an old encoding, and "Alimentação" comes out garbled */
const UTF8 = "\ufeff";

/** Expenses as a CSV file, one a line */
export function toCsv(rows: CsvRow[]): string {
  const head = ["date", "amount", "category", "subcategory", "description", "merchant", "payment", "type", "priority", "recurring", "notes", "receipt"];
  const cells = (t: CsvRow) => [t.date, t.amount, t.category, t.subcategory, t.description, t.merchant, t.payment, t.type, t.priority, t.recurring, t.notes, t.receiptUrl];
  return UTF8 + [head, ...rows.map(cells)].map((row) => row.map(csvCell).join(",")).join("\n");
}
