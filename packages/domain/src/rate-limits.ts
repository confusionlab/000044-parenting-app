import type { DomainEvent, RateLimitPolicy } from "./schemas";

export type RateLimitResult = {
  allowed: boolean;
  nextAvailableAt: string | null;
  windowUsage: number;
};

function getWeekKey(date: Date): string {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((copy.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${copy.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function getLocalDateKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function getDateFromLocalKey(localDateKey: string): Date {
  return new Date(`${localDateKey}T00:00:00.000Z`);
}

function startOfNextDay(localDateKey: string): string {
  const current = getDateFromLocalKey(localDateKey);
  current.setUTCDate(current.getUTCDate() + 1);
  return current.toISOString();
}

function startOfNextWeek(localDateKey: string): string {
  const current = getDateFromLocalKey(localDateKey);
  const day = current.getUTCDay() || 7;
  current.setUTCDate(current.getUTCDate() + (8 - day));
  return current.toISOString();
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
    const usedToday = matchingEvents.some((event) => getLocalDateKey(event.occurredAt, timeZone) === todayKey);
    return {
      allowed: !usedToday,
      nextAvailableAt: usedToday ? startOfNextDay(todayKey) : null,
      windowUsage: usedToday ? 1 : 0,
    };
  }

  if (policy.type === "once_per_week") {
    const currentWeek = getWeekKey(new Date(nowIso));
    const usedThisWeek = matchingEvents.some((event) => getWeekKey(new Date(event.occurredAt)) === currentWeek);
    return {
      allowed: !usedThisWeek,
      nextAvailableAt: usedThisWeek ? startOfNextWeek(todayKey) : null,
      windowUsage: usedThisWeek ? 1 : 0,
    };
  }

  const usage = countRecent(matchingEvents, nowIso, policy.windowDays);
  const mostRecent = matchingEvents
    .map((event) => event.occurredAt)
    .sort((left, right) => right.localeCompare(left))[policy.maxCount - 1];

  return {
    allowed: usage < policy.maxCount,
    nextAvailableAt: usage < policy.maxCount || !mostRecent
      ? null
      : new Date(new Date(mostRecent).getTime() + policy.windowDays * 86400000).toISOString(),
    windowUsage: usage,
  };
}
