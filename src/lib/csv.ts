import type { Transaction } from "./types";

/** A value as a cell, in quotes when it has a comma, a quote or a line break in it */
export function csvCell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Expenses as a CSV file, one a line */
export function toCsv(rows: Transaction[]): string {
  const head = ["date", "amount", "category", "subcategory", "description", "merchant", "payment", "type", "priority", "recurring", "notes", "receipt"];
  const cells = (t: Transaction) => [t.date, t.amount, t.category, t.subcategory, t.description, t.merchant, t.payment, t.type, t.priority, t.recurring, t.notes, t.receiptUrl];
  return [head, ...rows.map(cells)].map((row) => row.map(csvCell).join(",")).join("\n");
}
