import type { DateTime } from "ts-luxon";
import { timeOfDay } from "@/lib/session-window";
import type { TimezoneDisplayState } from "@/lib/timezone-display";
import { zoneCity, zoneLabel } from "@/lib/timezone-names";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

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

/** The "Show times in" menu, offered only while the browser is in an away zone. */
export function timezoneMenuModel(state: TimezoneDisplayState, now: DateTime, userId: Id): Option<TimezoneMenuModel> {
  const { profileZone, awayZone, overrideActive } = state;
  if (awayZone.none) return None;
  const selected = overrideActive ? TimezoneChoice.Browser : TimezoneChoice.Profile;
  const row = (choice: TimezoneChoice, zone: string, detail: (clock: string) => string): TimezoneChoiceRow => ({
    choice,
    title: zoneLabel(zone),
    detail: detail(timeOfDay(now.setZone(zone))),
    selected: choice === selected,
  });
  return Some({
    heading: "Show times in",
    selected,
    choices: [
      row(TimezoneChoice.Profile, profileZone, (clock) => `Your time zone · ${clock} now`),
      row(
        TimezoneChoice.Browser,
        awayZone.val,
        (clock) => `Where you are now · ${clock}. This device only, until you are back on ${zoneLabel(profileZone)}`
      ),
    ],
    link: {
      title: `Change my time zone to ${zoneCity(awayZone.val)}`,
      detail: "For a more permanent move. Also changes the times in your emails and reminders",
      href: profileZoneHref(userId, ProfileZoneFill.Browser),
    },
  });
}

export function chipLabel(displayZone: string, size: TimezoneChipSize): string {
  const label = zoneLabel(displayZone);
  return size === TimezoneChipSize.Week ? `Showing ${label}` : label;
}

export function chipAccessibleName(displayZone: string): string {
  return `Time zone: showing ${zoneLabel(displayZone)}`;
}
