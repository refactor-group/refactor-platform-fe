import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import {
  type ZoneInputs,
  overrideActive,
  overrideIsStale,
  pairKey,
  resolveTimezoneDisplay,
  shouldPrompt,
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

describe("zonesDiffer", () => {
  it("is true when the offsets differ", () => {
    expect(zonesDiffer(CHICAGO, LISBON, winter)).toBe(true);
  });

  it("follows daylight saving: Chicago and Mexico City agree in winter only", () => {
    expect(zonesDiffer(CHICAGO, MEXICO_CITY, winter)).toBe(false);
    expect(zonesDiffer(CHICAGO, MEXICO_CITY, summer)).toBe(true);
  });

  it("is false for different zones on one offset, in both seasons", () => {
    expect(zonesDiffer(LONDON, LISBON, winter)).toBe(false);
    expect(zonesDiffer(LONDON, LISBON, summer)).toBe(false);
  });

  it("is false for two ids of one zone", () => {
    expect(zonesDiffer("Asia/Calcutta", "Asia/Kolkata", winter)).toBe(false);
  });

  it("is false when a zone cannot be resolved", () => {
    expect(zonesDiffer(CHICAGO, "Not/AZone", winter)).toBe(false);
  });
});

describe("usableBrowserZone", () => {
  it.each(["", "UTC", "GMT", "Etc/UTC", "Etc/GMT+5", "Etc/Unknown", "Not/AZone"])(
    "treats %j as unknown",
    (raw) => {
      expect(usableBrowserZone(raw)).toEqual(None);
    }
  );

  it("keeps a real zone", () => {
    expect(usableBrowserZone(LISBON)).toEqual(Some(LISBON));
  });
});

describe("the override, with the profile in Chicago", () => {
  it("is active while the browser is still in the stored zone", () => {
    const given = inputs(CHICAGO, Some(LISBON), Some(LISBON));
    expect(overrideActive(given)).toBe(true);
    expect(overrideIsStale(given)).toBe(false);
    const state = resolveTimezoneDisplay(given);
    expect(state.displayZone).toBe(LISBON);
    expect(state.differ).toBe(true);
    expect(state.overrideActive).toBe(true);
  });

  it("is not active without a stored zone", () => {
    const given = inputs(CHICAGO, Some(LISBON), None);
    expect(overrideActive(given)).toBe(false);
    const state = resolveTimezoneDisplay(given);
    expect(state.displayZone).toBe(CHICAGO);
    expect(state.differ).toBe(true);
  });

  it("is stale once the browser is back in the profile zone", () => {
    const given = inputs(CHICAGO, Some(CHICAGO), Some(LISBON));
    expect(overrideActive(given)).toBe(false);
    expect(overrideIsStale(given)).toBe(true);
    const state = resolveTimezoneDisplay(given);
    expect(state.displayZone).toBe(CHICAGO);
    expect(state.differ).toBe(false);
  });

  it("is stale once the browser is in a third zone", () => {
    const given = inputs(CHICAGO, Some(TOKYO), Some(LISBON));
    expect(overrideActive(given)).toBe(false);
    expect(overrideIsStale(given)).toBe(true);
    const state = resolveTimezoneDisplay(given);
    expect(state.displayZone).toBe(CHICAGO);
    expect(state.differ).toBe(true);
  });

  it("is stale for a different id on the stored zone's offset", () => {
    const given = inputs(CHICAGO, Some(LONDON), Some(LISBON));
    expect(overrideActive(given)).toBe(false);
    expect(overrideIsStale(given)).toBe(true);
  });

  it("is stale when the browser zone is unknown", () => {
    const given = inputs(CHICAGO, None, Some(LISBON));
    expect(overrideActive(given)).toBe(false);
    expect(overrideIsStale(given)).toBe(true);
    expect(resolveTimezoneDisplay(given).differ).toBe(false);
  });

  it("is stale when the stored zone shares the profile's offset", () => {
    const given = inputs(CHICAGO, Some(MEXICO_CITY), Some(MEXICO_CITY));
    expect(overrideActive(given)).toBe(false);
    expect(overrideIsStale(given)).toBe(true);
  });
});

describe("the override, with the profile in Lisbon", () => {
  it("is stale when the browser and stored zone are Lisbon too", () => {
    const given = inputs(LISBON, Some(LISBON), Some(LISBON));
    expect(overrideActive(given)).toBe(false);
    expect(overrideIsStale(given)).toBe(true);
  });
});

describe("shouldPrompt", () => {
  const lisbonPair = pairKey(CHICAGO, LISBON);
  const stateFor = (browser: Option<string>, override: Option<string> = None) =>
    resolveTimezoneDisplay(inputs(CHICAGO, browser, override));

  it("joins the pair with a bar", () => {
    expect(lisbonPair).toBe("America/Chicago|Europe/Lisbon");
  });

  it("asks when the zones differ and nothing is answered", () => {
    expect(shouldPrompt(stateFor(Some(LISBON)), [])).toBe(true);
  });

  it("stays quiet once the pair is answered", () => {
    expect(shouldPrompt(stateFor(Some(LISBON)), [lisbonPair])).toBe(false);
  });

  it("asks again for a different pair", () => {
    expect(shouldPrompt(stateFor(Some(TOKYO)), [lisbonPair])).toBe(true);
  });

  it("stays quiet while the override is active", () => {
    expect(shouldPrompt(stateFor(Some(LISBON), Some(LISBON)), [])).toBe(false);
  });

  it("stays quiet when the zones do not differ", () => {
    expect(shouldPrompt(stateFor(Some(CHICAGO)), [])).toBe(false);
  });

  it("stays quiet when the browser zone is unknown", () => {
    expect(shouldPrompt(stateFor(None), [])).toBe(false);
  });
});
