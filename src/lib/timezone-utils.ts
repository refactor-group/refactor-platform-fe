import { DateTime } from "ts-luxon";
import { zoneCity } from "@/lib/timezone-names";

export interface TimezoneOption {
  value: string;
  label: string;
}

// Memoized timezone list to avoid recomputing on every call
let cachedTimezones: TimezoneOption[] | null = null;

/**
 * Get region prefix from a timezone (e.g., "America" from "America/New_York")
 */
function getTimezoneRegion(timezone: string): string {
  return timezone.split('/')[0];
}

const byValue = (a: TimezoneOption, b: TimezoneOption) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0);

/**
 * The browser region's zones and a few major ones, plus the browser zone and `including`, one per label.
 * Where zones share a label (Asia/Calcutta, Asia/Kolkata), `including` wins, then the browser zone.
 */
export function getTimezones(including: readonly string[] = []): TimezoneOption[] {
  const kept = [...new Set([...including, getBrowserTimezone()])];
  const now = DateTime.now();
  const byLabel = new Map<string, TimezoneOption>();
  const add = (tz: TimezoneOption) => {
    if (!byLabel.has(tz.label)) byLabel.set(tz.label, tz);
  };
  for (const value of kept) add({ value, label: formatTimezoneLabel(value, now) });
  for (const tz of getBaseTimezones()) if (!kept.includes(tz.value)) add(tz);
  return [...byLabel.values()].sort(byValue);
}

function getBaseTimezones(): TimezoneOption[] {
  // Return cached result if already computed
  if (cachedTimezones) {
    return cachedTimezones;
  }

  try {
    // Use the modern Intl.supportedValuesOf API
    if ('supportedValuesOf' in Intl) {
      const allTimezones = Intl.supportedValuesOf('timeZone');
      const browserTimezone = getBrowserTimezone();
      const userRegion = getTimezoneRegion(browserTimezone);
      
      // Filter timezones to user's region first, then add a few major global cities
      const regionalTimezones = allTimezones.filter(tz => tz.startsWith(`${userRegion}/`));
      
      // Add major global timezones that users commonly need
      const majorGlobalTimezones = [
        'UTC',
        'America/New_York',
        'America/Chicago', 
        'America/Denver',
        'America/Los_Angeles',
        'Europe/London',
        'Europe/Paris',
        'Europe/Berlin',
        'Asia/Tokyo',
        'Asia/Shanghai',
        'Asia/Kolkata',
        'Australia/Sydney'
      ].filter(tz => !regionalTimezones.includes(tz));
      
      // Combine regional timezones with major global ones
      const filteredTimezones = [...regionalTimezones, ...majorGlobalTimezones];
      
      // Pre-compute current time for efficiency
      const now = DateTime.now();
      
      cachedTimezones = filteredTimezones
        .sort()
        .map(tz => ({
          value: tz,
          label: formatTimezoneLabel(tz, now)
        }));
      
      return cachedTimezones;
    }
  } catch (error) {
    console.warn('Intl.supportedValuesOf not available, using browser timezone only:', error);
  }

  // Fallback if API not available
  const fallback = [{ value: getBrowserTimezone(), label: formatTimezoneLabel(getBrowserTimezone()) }];
  cachedTimezones = fallback;
  return fallback;
}

/**
 * Format timezone string into a human-readable label
 */
function formatTimezoneLabel(timezone: string, baseTime?: DateTime): string {
  try {
    const now = baseTime ? baseTime.setZone(timezone) : DateTime.now().setZone(timezone);
    if (!now.isValid) return timezone;
    return `${zoneCity(timezone)} (${now.toFormat('ZZ')})`;
  } catch {
    return timezone;
  }
}

/**
 * Get the user's browser timezone as a fallback
 */
export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch (error) {
    console.warn("Failed to get browser timezone:", error);
    return "UTC";
  }
}

/**
 * Validate if a timezone string is valid
 */
export function isValidTimezone(timezone: string): boolean {
  try {
    DateTime.now().setZone(timezone);
    return true;
  } catch {
    return false;
  }
}

// Calendars work in plain days: midnight in the browser's timezone. These map
// such a day to and from a profile timezone without shifting it.

/** The calendar day picked in `date`, as midnight in `timezone`. */
export function pickedDayIn(date: Date, timezone: string): DateTime {
  return DateTime.fromObject(
    { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() },
    { zone: timezone }
  );
}

/** `local`'s calendar day, as the browser-midnight Date a calendar expects. */
export function calendarDayOf(local: DateTime): Date {
  return new Date(local.year, local.month - 1, local.day);
}
