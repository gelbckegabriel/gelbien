import { describe, expect, it } from "vitest";
import { shredPlan } from "./shred";

const PHONE = { width: 375, height: 812 };
const LAPTOP = { width: 1440, height: 900 };

describe("shredPlan", () => {
  it("cuts the whole ticket, one strip right after the other", () => {
    for (const [ticket, screen] of [[{ width: 335, height: 543 }, PHONE], [{ width: 1031, height: 464 }, LAPTOP]] as const) {
      const { strips } = shredPlan(ticket, screen);
      let end = 0;
      for (const s of strips) {
        expect(s.x).toBe(end);
        expect(s.width).toBeGreaterThan(0);
        end = s.x + s.width;
      }
      expect(end).toBe(ticket.width);
    }
  });

  it("shows the ticket whole over the slot, clear of the message at the top, and centred", () => {
    for (const [ticket, screen] of [[{ width: 335, height: 543 }, PHONE], [{ width: 1031, height: 464 }, LAPTOP]] as const) {
      const { slot, scale, left } = shredPlan(ticket, screen);
      expect(slot - ticket.height * scale).toBeGreaterThanOrEqual(90);
      expect(slot).toBeLessThan(screen.height);
      expect(Math.abs(left * 2 + ticket.width * scale - screen.width)).toBeLessThanOrEqual(1);
    }
  });

  it("doesn't shrink a long ticket past recognising it", () => {
    expect(shredPlan({ width: 335, height: 1600 }, PHONE).scale).toBe(0.56);
  });

  it("hangs the outer strips outwards", () => {
    const { strips } = shredPlan({ width: 335, height: 543 }, PHONE);
    // hung from the top, turning to the right (clockwise) takes the foot to the left
    expect(strips[0].turn).toBeGreaterThan(0);
    expect(strips.at(-1)!.turn).toBeLessThan(0);
  });
});
