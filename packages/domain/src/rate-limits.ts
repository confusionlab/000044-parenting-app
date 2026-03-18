import type { DomainEvent, RateLimitPolicy } from "./schemas";

export type RateLimitResult = {
  allowed: boolean;
  nextAvailableAt: string | null;
  windowUsage: number;
};

type LocalDateParts = {
  year: number;
  month: number;
  day: number;
};

type LocalDateTimeParts = LocalDateParts & {
  hour: number;
  minute: number;
  second: number;
};

function parseLocalDateKey(localDateKey: string): LocalDateParts {
  const [year, month, day] = localDateKey.split("-").map(Number);
  return { year, month, day };
}

function formatLocalDateKey(date: Date): string {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function addDaysToLocalDateKey(localDateKey: string, days: number): string {
  const { year, month, day } = parseLocalDateKey(localDateKey);
  const current = new Date(Date.UTC(year, month - 1, day, 12));
  current.setUTCDate(current.getUTCDate() + days);
  return formatLocalDateKey(current);
}

function getWeekKey(localDateKey: string): string {
  const { year, month, day } = parseLocalDateKey(localDateKey);
  const copy = new Date(Date.UTC(year, month - 1, day, 12));
  const dayOfWeek = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() + 4 - dayOfWeek);
  const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    (copy.getTime() - yearStart.getTime()) / 86400000 / 7 + 1 / 7,
  );
  return `${copy.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function getLocalDateKey(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error(`Could not derive local date key for time zone "${timeZone}".`);
  }

  return `${year}-${month}-${day}`;
}

function getLocalDateTimeParts(date: Date, timeZone: string): LocalDateTimeParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const getValue = (type: Intl.DateTimeFormatPartTypes) => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new Error(`Could not derive ${type} for time zone "${timeZone}".`);
    }
    return Number(value);
  };

  return {
    year: getValue("year"),
    month: getValue("month"),
    day: getValue("day"),
    hour: getValue("hour"),
    minute: getValue("minute"),
    second: getValue("second"),
  };
}

function getTimeZoneOffsetMilliseconds(date: Date, timeZone: string): number {
  const parts = getLocalDateTimeParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - date.getTime();
}

function startOfLocalDay(localDateKey: string, timeZone: string): string {
  const { year, month, day } = parseLocalDateKey(localDateKey);
  const guess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const firstOffset = getTimeZoneOffsetMilliseconds(guess, timeZone);
  let result = new Date(guess.getTime() - firstOffset);
  const refinedOffset = getTimeZoneOffsetMilliseconds(result, timeZone);

  if (refinedOffset !== firstOffset) {
    result = new Date(guess.getTime() - refinedOffset);
  }

  return result.toISOString();
}

function startOfNextDay(localDateKey: string, timeZone: string): string {
  return startOfLocalDay(addDaysToLocalDateKey(localDateKey, 1), timeZone);
}

function startOfNextWeek(localDateKey: string, timeZone: string): string {
  const { year, month, day } = parseLocalDateKey(localDateKey);
  const current = new Date(Date.UTC(year, month - 1, day, 12));
  const dayOfWeek = current.getUTCDay() || 7;
  return startOfLocalDay(
    addDaysToLocalDateKey(localDateKey, 8 - dayOfWeek),
    timeZone,
  );
}

function countRecent(events: DomainEvent[], nowIso: string, windowDays: number): number {
  const now = new Date(nowIso).getTime();
  const lowerBound = now - windowDays * 86400000;
  return events.filter((event) => new Date(event.occurredAt).getTime() >= lowerBound).length;
}

export function evaluateRateLimit(
  policy: RateLimitPolicy,
  matchingEvents: DomainEvent[],
  nowIso: string,
  timeZone: string,
): RateLimitResult {
  if (policy.type === "none") {
    return { allowed: true, nextAvailableAt: null, windowUsage: matchingEvents.length };
  }

  const todayKey = getLocalDateKey(nowIso, timeZone);
  if (policy.type === "once_per_day") {
    const usedToday = matchingEvents.some(
      (event) => getLocalDateKey(event.occurredAt, timeZone) === todayKey,
    );
    return {
      allowed: !usedToday,
      nextAvailableAt: usedToday ? startOfNextDay(todayKey, timeZone) : null,
      windowUsage: usedToday ? 1 : 0,
    };
  }

  if (policy.type === "once_per_week") {
    const currentWeek = getWeekKey(todayKey);
    const usedThisWeek = matchingEvents.some(
      (event) => getWeekKey(getLocalDateKey(event.occurredAt, timeZone)) === currentWeek,
    );
    return {
      allowed: !usedThisWeek,
      nextAvailableAt: usedThisWeek ? startOfNextWeek(todayKey, timeZone) : null,
      windowUsage: usedThisWeek ? 1 : 0,
    };
  }

  const usage = countRecent(matchingEvents, nowIso, policy.windowDays);
  const mostRecent = matchingEvents
    .map((event) => event.occurredAt)
    .sort((left, right) => right.localeCompare(left))[policy.maxCount - 1];

  return {
    allowed: usage < policy.maxCount,
    nextAvailableAt:
      usage < policy.maxCount || !mostRecent
        ? null
        : new Date(
            new Date(mostRecent).getTime() + policy.windowDays * 86400000,
          ).toISOString(),
    windowUsage: usage,
  };
}
