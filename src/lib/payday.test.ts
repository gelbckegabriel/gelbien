import { describe, expect, it } from "vitest";
import { nextPayday, paydayCode, paydaysBetween, readPayday, usualPaydays, writePayday } from "./payday";
import { sum } from "./utils";

const dates = (code: string, from: string, to: string) => paydaysBetween(readPayday(code)!, from, to).map((p) => p.date);

describe("when pay comes in", () => {
  it("is every two weeks from a day it did, before it too", () => {
    expect(dates("biweekly:2027-01-08", "2026-12-31", "2027-03-01")).toEqual(["2027-01-08", "2027-01-22", "2027-02-05", "2027-02-19"]);
    expect(dates("biweekly:2027-01-08", "2026-11-26", "2026-12-31")).toEqual(["2026-11-27", "2026-12-11", "2026-12-25"]);
    // after the first day, and on the last
    expect(dates("biweekly:2027-01-08", "2027-01-08", "2027-01-22")).toEqual(["2027-01-22"]);
    expect(dates("weekly:2027-01-08", "2027-01-01", "2027-01-31")).toEqual(["2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]);
  });

  it("is a day or two of the month, the Friday before when that's a weekend", () => {
    // the 31st is the last day there is; January 31, 2027 is a Sunday, May 15 a Saturday
    expect(dates("monthly:15,31", "2026-12-31", "2027-02-28")).toEqual(["2027-01-15", "2027-01-29", "2027-02-15", "2027-02-26"]);
    expect(dates("monthly:15", "2027-04-30", "2027-05-31")).toEqual(["2027-05-14"]);
    // August 1, 2027 is a Sunday: it's July that sees it
    expect(dates("monthly:1", "2027-07-02", "2027-08-02")).toEqual(["2027-07-30"]);
  });

  it("brings a year's pay in a year", () => {
    for (const code of ["weekly:2027-01-01", "biweekly:2027-01-01", "monthly:15", "monthly:15,31"]) {
      const parts = sum(paydaysBetween(readPayday(code)!, "2026-12-31", "2027-12-31"), (p) => p.part);
      expect(Math.abs(parts - 12)).toBeLessThan(0.5);
    }
    expect(["weekly:2027-01-01", "biweekly:2027-01-01", "monthly:15,31"].map((c) => usualPaydays(readPayday(c)!))).toEqual([4, 2, 2]);
  });

  it("says the next one, today's included", () => {
    expect(nextPayday(readPayday("biweekly:2027-01-08")!, "2027-01-08").date).toBe("2027-01-08");
    expect(nextPayday(readPayday("biweekly:2027-01-08")!, "2027-01-09").date).toBe("2027-01-22");
    expect(nextPayday(readPayday("monthly:31")!, "2026-12-31")).toEqual({ date: "2026-12-31", part: 1 });
  });

  it("is kept as one word, and whatever else is typed there is nothing", () => {
    expect(writePayday({ days: [31, 15] })).toBe("monthly:15,31");
    for (const code of ["", "biweekly:2027-01-08", "weekly:2027-01-08", "monthly:15", "monthly:15,31"]) expect(writePayday(readPayday(code))).toBe(code);
    expect(paydayCode(" Biweekly: 2027-01-08 ")).toBe("biweekly:2027-01-08");
    for (const typed of ["Fridays", "monthly", "monthly:", "monthly:0", "monthly:32", "monthly:1,2,3", "monthly:1.5", "biweekly:soon", "biweekly:2027-02-30", "46265", "true"]) expect(paydayCode(typed)).toBe("");
  });
});
