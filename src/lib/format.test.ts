import { describe, expect, it } from "vitest";
import { todayISO } from "./format";

describe("todayISO", () => {
  // 13 декабря 02:00 по UTC — в Нью-Йорке ещё вечер 12 декабря.
  const lateEvening = new Date("2026-12-13T02:00:00Z");

  it("считает дату в часовом поясе клуба, а не сервера", () => {
    expect(todayISO(lateEvening, "America/New_York")).toBe("2026-12-12");
    expect(todayISO(lateEvening, "UTC")).toBe("2026-12-13");
  });

  it("дополняет месяц и день нулями", () => {
    expect(todayISO(new Date("2027-03-05T12:00:00Z"), "UTC")).toBe("2027-03-05");
  });
});
