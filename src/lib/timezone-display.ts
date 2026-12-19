import { DateTime } from "ts-luxon";
import { isValidTimezone } from "@/lib/timezone-utils";
import { type Option, None, Some } from "@/types/option";

export interface ZoneInputs {
  profile: string;
  /** None when unknown. */
  browser: Option<string>;
  /** The stored override: the profile and browser pair it was chosen for. */
  override: Option<string>;
  now: DateTime;
}

export interface TimezoneDisplayState {
  displayZone: string;
  profileZone: string;
  browserZone: Option<string>;
  /** The profile and browser offsets differ now. */
  differ: boolean;
  overrideActive: boolean;
}

/**
 * The profile's zone once signed in, else the browser's. The signed-out default user (no id) carries "UTC",
 * which isn't anyone's choice, and a zone luxon can't resolve would render "Invalid DateTime".
 */
export function profileZoneOf(sessionId: string | undefined, sessionZone: string | undefined, browserZone: string): string {
  if (!sessionId || !sessionZone) return browserZone;
  return isValidTimezone(sessionZone) ? sessionZone : browserZone;
}

/** The browser's zone, or None when it reports UTC, a fixed offset or an id luxon cannot resolve. */
export function usableBrowserZone(raw: string): Option<string> {
  if (raw === "" || raw === "UTC" || raw === "GMT" || raw.startsWith("Etc/")) return None;
  return isValidTimezone(raw) ? Some(raw) : None;
}

/** Whether the two zones' UTC offsets differ at `now`. Browsers disagree on ids, so names are never compared. */
export function zonesDiffer(a: string, b: string, now: DateTime): boolean {
  const inA = now.setZone(a);
  const inB = now.setZone(b);
  if (!inA.isValid || !inB.isValid) return false;
  return inA.offset !== inB.offset;
}

export function overrideActive({ profile, browser, override, now }: ZoneInputs): boolean {
  return (
    override.some &&
    browser.some &&
    override.val === pairKey(profile, browser.val) &&
    zonesDiffer(profile, browser.val, now)
  );
}

export function overrideIsStale(inputs: ZoneInputs): boolean {
  return inputs.override.some && !overrideActive(inputs);
}

export function resolveTimezoneDisplay(inputs: ZoneInputs): TimezoneDisplayState {
  const { profile, browser, now } = inputs;
  const active = overrideActive(inputs);
  return {
    displayZone: active && browser.some ? browser.val : profile,
    profileZone: profile,
    browserZone: browser,
    differ: browser.some && zonesDiffer(profile, browser.val, now),
    overrideActive: active,
  };
}

export function pairKey(profile: string, browser: string): string {
  return `${profile}|${browser}`;
}

export function shouldPrompt(state: TimezoneDisplayState, answered: readonly string[]): boolean {
  return (
    state.differ &&
    !state.overrideActive &&
    state.browserZone.some &&
    !answered.includes(pairKey(state.profileZone, state.browserZone.val))
  );
}
