import { describe, expect, it } from "vitest";
import {
  DEFAULT_DAILY_VOICE_LIMIT_MINUTES,
  getDailyLimitSeconds,
  getDayRange,
  getUsageTimezone,
} from "../usage-config";

describe("getDailyLimitSeconds", () => {
  it("defaults to 30 minutes", () => {
    expect(DEFAULT_DAILY_VOICE_LIMIT_MINUTES).toBe(30);
    expect(getDailyLimitSeconds({})).toBe(1800);
  });

  it("honors DAILY_VOICE_LIMIT_MINUTES", () => {
    expect(getDailyLimitSeconds({ DAILY_VOICE_LIMIT_MINUTES: "45" })).toBe(2700);
    expect(getDailyLimitSeconds({ DAILY_VOICE_LIMIT_MINUTES: "10" })).toBe(600);
  });

  it("falls back to the default for invalid values", () => {
    expect(getDailyLimitSeconds({ DAILY_VOICE_LIMIT_MINUTES: "abc" })).toBe(1800);
    expect(getDailyLimitSeconds({ DAILY_VOICE_LIMIT_MINUTES: "0" })).toBe(1800);
    expect(getDailyLimitSeconds({ DAILY_VOICE_LIMIT_MINUTES: "-5" })).toBe(1800);
    expect(getDailyLimitSeconds({ DAILY_VOICE_LIMIT_MINUTES: "" })).toBe(1800);
  });
});

describe("getUsageTimezone", () => {
  it("returns undefined (server local) when unset or empty", () => {
    expect(getUsageTimezone({})).toBeUndefined();
    expect(getUsageTimezone({ USAGE_TIMEZONE: "" })).toBeUndefined();
  });

  it("returns the configured IANA name", () => {
    expect(getUsageTimezone({ USAGE_TIMEZONE: "Asia/Manila" })).toBe("Asia/Manila");
  });
});

describe("getDayRange", () => {
  it("uses server-local midnight when no timezone is configured", () => {
    const now = new Date(2026, 6, 17, 15, 30, 0);
    const { start, end } = getDayRange(now);

    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(6);
    expect(start.getDate()).toBe(17);
    expect(start.getHours()).toBe(0);
    expect(end.getTime() - start.getTime()).toBe(24 * 3600 * 1000 - 1);
  });

  it("computes UTC day boundaries for the UTC timezone", () => {
    const now = new Date("2026-07-17T15:30:00Z");
    const { start, end } = getDayRange(now, "UTC");

    expect(start.toISOString()).toBe("2026-07-17T00:00:00.000Z");
    expect(end.toISOString()).toBe("2026-07-17T23:59:59.999Z");
  });

  it("computes Manila day boundaries (UTC+8, no DST)", () => {
    // 2026-07-17 18:00 UTC = 2026-07-18 02:00 in Manila → Manila day is the 18th.
    const now = new Date("2026-07-17T18:00:00Z");
    const { start } = getDayRange(now, "Asia/Manila");

    expect(start.toISOString()).toBe("2026-07-17T16:00:00.000Z");
  });

  it("keeps a time clearly inside the day within its boundaries", () => {
    const now = new Date("2026-07-17T12:00:00Z");
    const { start, end } = getDayRange(now, "America/Los_Angeles");

    expect(now.getTime()).toBeGreaterThanOrEqual(start.getTime());
    expect(now.getTime()).toBeLessThanOrEqual(end.getTime());
  });
});
