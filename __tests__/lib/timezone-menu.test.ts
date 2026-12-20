import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import type { TimezoneDisplayState } from "@/lib/timezone-display";
import {
  TimezoneChipSize,
  TimezoneChoice,
  chipAccessibleName,
  chipLabel,
  timezoneMenuModel,
} from "@/lib/timezone-menu";
import { None, Some } from "@/types/option";

const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";
const NOW = DateTime.fromISO("2026-08-18T15:36:00Z", { zone: "utc" });

function state(overrideActive: boolean): TimezoneDisplayState {
  return {
    displayZone: overrideActive ? LISBON : CHICAGO,
    profileZone: CHICAGO,
    awayZone: Some(LISBON),
    overrideActive,
  };
}

const PROFILE_ROW = {
  choice: TimezoneChoice.Profile,
  title: "Chicago time",
  detail: "Your time zone · 10:36 AM now",
};
const BROWSER_ROW = {
  choice: TimezoneChoice.Browser,
  title: "Lisbon time",
  detail: "Where you are now · 4:36 PM. This device only, until you are back on Chicago time",
};
const MOVE_LINK = {
  title: "Change my time zone to Lisbon",
  detail: "For a more permanent move. Also changes the times in your emails and reminders",
  href: "/members/u1/profile?focus=timezone&fill=browser",
};

describe("timezoneMenuModel", () => {
  it.each([
    ["the profile's", false, TimezoneChoice.Profile],
    ["the browser's, while the override is active", true, TimezoneChoice.Browser],
  ])("offers both zones while they differ, selecting %s", (_case, overrideActive, selected) => {
    expect(timezoneMenuModel(state(overrideActive), NOW, "u1")).toEqual(Some({
      heading: "Show times in",
      selected,
      choices: [
        { ...PROFILE_ROW, selected: !overrideActive },
        { ...BROWSER_ROW, selected: overrideActive },
      ],
      link: MOVE_LINK,
    }));
  });

  it("offers no menu while the zones match", () => {
    expect(timezoneMenuModel({ ...state(false), awayZone: None }, NOW, "u1")).toEqual(None);
  });
});

describe("chip wording", () => {
  it("says Showing on the week grid and names the zone alone inline", () => {
    expect(chipLabel(LISBON, TimezoneChipSize.Week)).toBe("Showing Lisbon time");
    expect(chipLabel(LISBON, TimezoneChipSize.Inline)).toBe("Lisbon time");
  });

  it("names the control and the zone for assistive tech", () => {
    expect(chipAccessibleName(LISBON)).toBe("Time zone: showing Lisbon time");
  });
});
