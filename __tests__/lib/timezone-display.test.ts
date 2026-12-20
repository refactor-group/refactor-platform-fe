import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import {
  type ZoneInputs,
  overrideActive,
  overrideIsStale,
  pairKey,
  profileZoneOf,
  resolveTimezoneDisplay,
  promptZone,
  usableBrowserZone,
  zonesDiffer,
} from "@/lib/timezone-display";
import { type Option, None, Some } from "@/types/option";

const winter = DateTime.fromISO("2026-12-10T12:00:00Z", { zone: "utc" });
const summer = DateTime.fromISO("2026-07-01T12:00:00Z", { zone: "utc" });

const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";
const LONDON = "Europe/London";
const TOKYO = "Asia/Tokyo";
const MEXICO_CITY = "America/Mexico_City";
const NEW_YORK = "America/New_York";
/** The override stored when `browser` was chosen with a Chicago profile. */
const chose = (browser: string) => Some(pairKey(CHICAGO, browser));

const inputs = (profile: string, browser: Option<string>, override: Option<string>): ZoneInputs => ({
  profile,
  browser,
  override,
  now: winter,
});

const originalNow = Settings.now;
beforeEach(() => {
  Settings.now = () => winter.toMillis();
});
afterEach(() => {
  Settings.now = originalNow;
});

describe("profileZoneOf", () => {
  it("falls back to the browser zone when the profile's zone can't be resolved", () => {
    expect(profileZoneOf("user-a", CHICAGO, LISBON)).toBe(CHICAGO);
    expect(profileZoneOf("user-a", "Not/AZone", LISBON)).toBe(LISBON);
  });
});

describe("zonesDiffer", () => {
  it.each([
    ["offsets that differ", CHICAGO, LISBON, winter, true],
    ["Chicago and Mexico City in winter", CHICAGO, MEXICO_CITY, winter, false],
    ["Chicago and Mexico City in summer", CHICAGO, MEXICO_CITY, summer, true],
    ["London and Lisbon in winter", LONDON, LISBON, winter, false],
    ["London and Lisbon in summer", LONDON, LISBON, summer, false],
    ["two ids of one zone", "Asia/Calcutta", "Asia/Kolkata", winter, false],
    ["a zone that cannot be resolved", CHICAGO, "Not/AZone", winter, false],
  ])("is right for %s", (_label, a, b, now, differ) => {
    expect(zonesDiffer(a, b, now)).toBe(differ);
  });
});

describe("usableBrowserZone", () => {
  it.each([
    ...["", "UTC", "GMT", "Etc/UTC", "Etc/GMT+5", "Etc/Unknown", "Not/AZone"].map((raw) => [raw, None] as const),
    [LISBON, Some(LISBON)] as const,
  ])("reads %j as %j", (raw, zone) => {
    expect(usableBrowserZone(raw)).toEqual(zone);
  });
});

describe("the override", () => {
  it.each([
    ["active while the browser is still in the stored zone", CHICAGO, Some(LISBON), chose(LISBON), true, false, LISBON, true],
    ["not active without a stored zone", CHICAGO, Some(LISBON), None, false, false, CHICAGO, true],
    ["stale once the browser is back in the profile zone", CHICAGO, Some(CHICAGO), chose(LISBON), false, true, CHICAGO, false],
    ["stale once the browser is in a third zone", CHICAGO, Some(TOKYO), chose(LISBON), false, true, CHICAGO, true],
    ["stale for a different id on the stored zone's offset", CHICAGO, Some(LONDON), chose(LISBON), false, true, CHICAGO, true],
    ["stale when the browser zone is unknown", CHICAGO, None, chose(LISBON), false, true, CHICAGO, false],
    ["stale when the stored zone shares the profile's offset", CHICAGO, Some(MEXICO_CITY), chose(MEXICO_CITY), false, true, CHICAGO, false],
    ["stale once the profile moves to the browser zone", LISBON, Some(LISBON), chose(LISBON), false, true, LISBON, false],
    ["stale once the profile moves to a third zone", NEW_YORK, Some(LISBON), chose(LISBON), false, true, NEW_YORK, true],
  ] as const)("is %s", (_label, profile, browser, override, active, stale, displayZone, away) => {
    const given = inputs(profile, browser, override);
    expect(overrideActive(given)).toBe(active);
    expect(overrideIsStale(given)).toBe(stale);
    expect(resolveTimezoneDisplay(given)).toMatchObject({ displayZone, awayZone: away ? browser : None, overrideActive: active });
  });
});

describe("promptZone", () => {
  const lisbonPair = pairKey(CHICAGO, LISBON);
  const stateFor = (browser: Option<string>, override: Option<string>) =>
    resolveTimezoneDisplay(inputs(CHICAGO, browser, override));

  it("joins the pair with a bar", () => {
    expect(lisbonPair).toBe("America/Chicago|Europe/Lisbon");
  });

  it.each([
    ["asks when the zones differ and nothing is answered", Some(LISBON), None, [], true],
    ["stays quiet once the pair is answered", Some(LISBON), None, [lisbonPair], false],
    ["asks again for a different pair", Some(TOKYO), None, [lisbonPair], true],
    ["stays quiet while the override is active", Some(LISBON), chose(LISBON), [], false],
    ["stays quiet when the zones do not differ", Some(CHICAGO), None, [], false],
    ["stays quiet when the browser zone is unknown", None, None, [], false],
  ])("%s", (_label, browser, override, answered, prompt) => {
    expect(promptZone(stateFor(browser, override), answered)).toEqual(prompt ? browser : None);
  });
});
