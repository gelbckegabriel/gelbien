import { describe, expect, it } from "vitest";
import { moneyTextWidth } from "@/components/ui/misc";
import { makeFormatters, translate } from "./index";

describe("money formats", () => {
  const f = makeFormatters("en", "CAD");

  it("never rounds an amount: cents when there are any, no .00 on whole ones", () => {
    expect(f.amount(4.5)).toBe("$4.50");
    expect(f.amount(1200)).toBe("$1,200");
    expect(f.amount(2401.24)).toBe("$2,401.24");
    expect(f.amount(-12.3)).toBe("-$12.30");
    expect(f.amount(0.1 + 0.2)).toBe("$0.30");
    expect(f.amount(1199.999)).toBe("$1,200");
  });

  it("only abbreviates with a visible K in compact spots", () => {
    expect(f.moneyCompact(4.5)).toBe("$4.50");
    expect(f.moneyCompact(245.6)).toBe("$245.60");
    expect(f.moneyCompact(1250)).toBe("$1.3K");
  });

  it("says how much of the income an amount takes", () => {
    expect(f.share(1000, 3000)).toBe("33%");
    expect(f.share(1700, 5750)).toBe("30%");
    expect(f.share(3000, 3000)).toBe("100%");
    // a little is never said to be nothing, and nothing is
    expect(f.share(40, 5750)).toBe("<1%");
    expect(f.share(0, 5750)).toBe("0%");
    // the income still being typed: "3" on its way to 3000
    expect(f.share(1700, 3)).toBe(">999%");
    // no income: nothing to say, rather than a wrong number
    expect(f.share(1000, 0)).toBe("");
    expect(makeFormatters("fr", "CAD").share(40, 5750)).toMatch(/^<1\s%$/);
  });

  it("measures an amount with its smaller cents", () => {
    expect(moneyTextWidth("$2,578.76")).toBeCloseTo(0.65 + 4 * 0.6 + 0.2 + (0.2 + 1.2) * 0.7);
    expect(moneyTextWidth("2 578,76 $")).toBeCloseTo(0.6 + 0.25 + 3 * 0.6 + (0.2 + 1.2) * 0.7 + 0.25 + 0.65);
    expect(moneyTextWidth("$1,200")).toBeCloseTo(0.65 + 0.2 + 4 * 0.6);
  });
});

describe("months and days inside a sentence", () => {
  const [pt, fr, english] = (["pt", "fr", "en"] as const).map((l) => makeFormatters(l, "CAD"));

  it("are written small in Portuguese and French, and as always in English", () => {
    expect(translate("pt", "dash.spentIn", { month: pt.monthName("2026-12") })).toBe("Gasto em dezembro");
    expect(translate("fr", "dash.spentIn", { month: fr.monthName("2026-12") })).toBe("Dépensé en décembre");
    expect(translate("en", "dash.spentIn", { month: english.monthName("2026-12") })).toBe("Spent in December");
    expect(translate("pt", "plans.c.until", { date: pt.monthYear("2027-06") })).toBe("até jun 2027");
    expect(translate("pt", "dash.week.peak", { day: pt.weekdayLong(6), amount: "$ 10" })).toBe("Mais supérfluo: sábado, $ 10 em média");
  });

  it("keep their capital where they start it", () => {
    expect(translate("pt", "review.prompt", { month: pt.monthName("2026-12") })).toBe("Dezembro acabou — veja como foi");
    expect(translate("fr", "budget.scope.month", { month: fr.monthShort("2026-12") })).toBe("Déc seulement");
  });

  it("run into the word before in French", () => {
    expect(translate("fr", "review.title", { month: fr.monthLong("2027-04") })).toBe("Bilan d'avril 2027");
    expect(translate("fr", "review.f.less", { pct: "5 %", month: fr.monthName("2026-10") })).toBe("5 % de moins qu'octobre");
    expect(translate("fr", "review.title", { month: fr.monthLong("2027-05") })).toBe("Bilan de mai 2027");
  });

  it("leaves everything else as it is: amounts, and names that happen to be a month's", () => {
    expect(translate("pt", "extra.room", { month: pt.monthName("2026-12"), from: "R$ 100", to: "R$ 150" })).toBe("Em dezembro, o limite vai de R$ 100 para R$ 150.");
    expect(translate("fr", "chart.share", { pct: "5 %", name: "Avril" })).toBe("5 % de Avril");
  });
});
