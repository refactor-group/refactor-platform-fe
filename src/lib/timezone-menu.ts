import type { DateTime } from "ts-luxon";
import { timeOfDay } from "@/lib/session-window";
import type { TimezoneDisplayState } from "@/lib/timezone-display";
import { zoneCity, zoneLabel } from "@/lib/timezone-names";
import type { Id } from "@/types/general";
import { None, Some } from "@/types/option";

export enum TimezoneChoice {
  Profile = "profile",
  Browser = "browser",
}

export enum TimezoneChipSize {
  Week = "week",
  Inline = "inline",
}

export interface TimezoneChoiceRow {
  choice: TimezoneChoice;
  title: string;
  detail: string;
  selected: boolean;
}

export interface TimezoneLinkRow {
  title: string;
  detail: string;
  href: string;
}

export interface TimezoneMenuModel {
  heading: string;
  selected: TimezoneChoice;
  choices: TimezoneChoiceRow[];
  link: TimezoneLinkRow;
}

const EMAILS = "Also changes the times in your emails and reminders";

export const PROFILE_ZONE_FIELD = "timezone";
export const FOCUS_PARAM = "focus";
export const FILL_PARAM = "fill";

export enum ProfileZoneFill {
  /** Leaves the saved zone in the field. */
  Saved = "saved",
  /** Picks the browser's zone, unsaved, so a Save moves the profile there. */
  Browser = "browser",
}

/** The profile page, with focus on its time zone field. */
export function profileZoneHref(userId: Id, fill: ProfileZoneFill): string {
  const href = `/members/${userId}/profile?${FOCUS_PARAM}=${PROFILE_ZONE_FIELD}`;
  return fill === ProfileZoneFill.Browser ? `${href}&${FILL_PARAM}=${fill}` : href;
}

/** The rows of the "Show times in" menu: both zones while they differ, else the profile's alone. */
export function timezoneMenuModel(state: TimezoneDisplayState, now: DateTime, userId: Id): TimezoneMenuModel {
  const { profileZone, browserZone, differ, overrideActive } = state;
  const away = differ && browserZone.some ? Some(browserZone.val) : None;
  const selected = away.some && overrideActive ? TimezoneChoice.Browser : TimezoneChoice.Profile;
  const row = (choice: TimezoneChoice, zone: string, detail: (clock: string) => string): TimezoneChoiceRow => ({
    choice,
    title: zoneLabel(zone),
    detail: detail(timeOfDay(now.setZone(zone))),
    selected: choice === selected,
  });
  const profile = row(TimezoneChoice.Profile, profileZone, (clock) => `Your time zone · ${clock} now`);
  const browser = (zone: string) =>
    row(
      TimezoneChoice.Browser,
      zone,
      (clock) => `Where you are now · ${clock}. This device only, until you are back on ${zoneLabel(profileZone)}`
    );
  return {
    heading: "Show times in",
    selected,
    choices: away.some ? [profile, browser(away.val)] : [profile],
    link: {
      title: away.some ? `Change my time zone to ${zoneCity(away.val)}` : "Change my time zone",
      detail: away.some ? `For a more permanent move. ${EMAILS}` : EMAILS,
      href: profileZoneHref(userId, away.some ? ProfileZoneFill.Browser : ProfileZoneFill.Saved),
    },
  };
}

export function chipLabel(displayZone: string, size: TimezoneChipSize): string {
  const label = zoneLabel(displayZone);
  return size === TimezoneChipSize.Week ? `Showing ${label}` : label;
}

export function chipAccessibleName(displayZone: string): string {
  return `Time zone: showing ${zoneLabel(displayZone)}`;
}
