/**
 * Daily voice-limit configuration (SRS §16). Pure module — no database
 * imports — so it is unit-testable without a MongoDB connection.
 *
 * - Allowance: DAILY_VOICE_LIMIT_MINUTES env var, default 30 minutes.
 * - Reset boundary: midnight in USAGE_TIMEZONE (IANA name, e.g.
 *   "America/Los_Angeles" or "Asia/Manila"). When unset, the server's local
 *   timezone is used — fine for self-hosted single-user use, but set it
 *   explicitly when deploying to a UTC host so the reset doesn't silently
 *   move to an unexpected hour.
 */

export const DEFAULT_DAILY_VOICE_LIMIT_MINUTES = 30;

type EnvVars = Record<string, string | undefined>;

export function getDailyLimitSeconds(env: EnvVars = process.env): number {
  const fallback = DEFAULT_DAILY_VOICE_LIMIT_MINUTES * 60;
  const raw = env.DAILY_VOICE_LIMIT_MINUTES;
  if (!raw) return fallback;

  const minutes = Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) return fallback;
  return Math.round(minutes * 60);
}

export function getUsageTimezone(env: EnvVars = process.env): string | undefined {
  return env.USAGE_TIMEZONE || undefined;
}

/**
 * The [start, end] of the calendar day containing `now` in the given
 * timezone (server-local when omitted).
 *
 * Note: the timezone offset is sampled at `now`; within an hour or two of a
 * DST transition the boundary can be off by the DST delta. Acceptable for a
 * personal daily allowance (and Asia/Manila has no DST).
 */
export function getDayRange(now: Date, timeZone?: string): { start: Date; end: Date } {
  if (!timeZone) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );

  // Wall-clock time in the target timezone, expressed as a UTC timestamp,
  // tells us the zone's current offset from UTC.
  const wallClockAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  const offsetMs = wallClockAsUtc - Math.floor(now.getTime() / 1000) * 1000;

  const midnightWallClockAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day)
  );
  const start = new Date(midnightWallClockAsUtc - offsetMs);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { start, end };
}
