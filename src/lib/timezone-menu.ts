import type { DateTime } from "ts-luxon";
import { timeOfDay } from "@/lib/session-window";
import type { TimezoneDisplayState } from "@/lib/timezone-display";
import { zoneCity, zoneLabel } from "@/lib/timezone-names";
import type { Id } from "@/types/general";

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

const HEADING = "Show times in";

const clockIn = (now: DateTime, zone: string): string => timeOfDay(now.setZone(zone));

function profileRow(zone: string, now: DateTime, selected: boolean): TimezoneChoiceRow {
  return {
    choice: TimezoneChoice.Profile,
    title: zoneLabel(zone),
    detail: `Your time zone · ${clockIn(now, zone)} now`,
    selected,
  };
}

function browserRow(zone: string, now: DateTime, selected: boolean): TimezoneChoiceRow {
  return {
    choice: TimezoneChoice.Browser,
    title: zoneLabel(zone),
    detail: `Where you are now · ${clockIn(now, zone)}. This device only, until you are back`,
    selected,
  };
}

/** The rows of the "Show times in" menu: both zones while they differ, else the profile's alone. */
export function timezoneMenuModel(state: TimezoneDisplayState, now: DateTime, userId: Id): TimezoneMenuModel {
  const { profileZone, browserZone, differ, overrideActive } = state;
  const href = `/members/${userId}/profile?focus=timezone`;
  if (!differ || browserZone.none) {
    return {
      heading: HEADING,
      selected: TimezoneChoice.Profile,
      choices: [profileRow(profileZone, now, true)],
      link: { title: "Change my time zone", detail: "Also changes the times in your emails and reminders", href },
    };
  }
  return {
    heading: HEADING,
    selected: overrideActive ? TimezoneChoice.Browser : TimezoneChoice.Profile,
    choices: [profileRow(profileZone, now, !overrideActive), browserRow(browserZone.val, now, overrideActive)],
    link: {
      title: `Change my time zone to ${zoneCity(browserZone.val)}`,
      detail: "For a more permanent move. Also changes the times in your emails and reminders",
      href,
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
