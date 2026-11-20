import { describe, expect, it } from "vitest";
import { fmtDay, relativeDay } from "../../src/lib/dates";

describe("dates", () => {
  it("formats Discogs times without a zone and server times with one", () => {
    expect(fmtDay("2024-10-15T10:15:40")).toBe("15 Oct 2024");
    expect(fmtDay("2026-11-01T00:00:00Z")).toBe("1 Nov 2026");
    expect(fmtDay("2027-11-20T10:00:00.000Z")).toBe("20 Nov 2027");
    expect(fmtDay("1990-09-17")).toBe("17 Sep 1990");
  });

  it("says today, yesterday, n days ago, then a date", () => {
    const now = new Date("2026-11-20T12:00:00Z");
    expect(relativeDay("2026-11-20T08:00:00Z", now)).toBe("today");
    expect(relativeDay("2026-11-19T08:00:00Z", now)).toBe("yesterday");
    expect(relativeDay("2026-11-15T08:00:00Z", now)).toBe("5 days ago");
    expect(relativeDay("2026-09-01T08:00:00Z", now)).toBe("1 Sep 2026");
  });
});
