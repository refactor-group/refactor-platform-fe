import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { theirTimeFor } from "@/lib/new-session-dialog-model";
import type { PersonEntry } from "@/lib/people";
import { theirTimeLine } from "@/lib/scheduling-copy";
import { type Option, None, Some } from "@/types/option";

const CHICAGO = "America/Chicago";
const LONDON = "Europe/London";
/** Thursday, December 17, 2026. */
const at = (time: string) => DateTime.fromISO(`2026-12-17T${time}`, { zone: CHICAGO });

describe("theirTimeLine", () => {
  it("gives their clock when it reads differently", () => {
    expect(theirTimeLine(at("15:15"), LONDON, "Caleb")).toEqual(Some("9:15 PM for Caleb"));
  });

  it("names their day when the time lands on another one", () => {
    expect(theirTimeLine(at("21:00"), LONDON, "Caleb")).toEqual(Some("Fri 3:00 AM for Caleb"));
    expect(theirTimeLine(at("09:00"), "Asia/Tokyo", "Kenji")).toEqual(Some("Fri 12:00 AM for Kenji"));
    expect(theirTimeLine(at("09:00"), "Pacific/Honolulu", "Lani")).toEqual(Some("5:00 AM for Lani"));
  });

  it("stays quiet when their clock reads the same", () => {
    expect(theirTimeLine(at("15:15"), CHICAGO, "Caleb")).toEqual(None);
    expect(theirTimeLine(at("15:15"), "America/Menominee", "Caleb")).toEqual(None);
  });

  it("follows each zone's own clock change", () => {
    // The US springs forward three weeks before the UK, so London is only 5 hours ahead.
    const march = DateTime.fromISO("2026-03-10T15:15", { zone: CHICAGO });
    expect(theirTimeLine(march, LONDON, "Caleb")).toEqual(Some("8:15 PM for Caleb"));
  });
});

describe("theirTimeFor", () => {
  const caleb = (timezone: Option<string>): Option<PersonEntry> =>
    Some({
      person: { userId: "caleb", firstName: "Caleb", fullName: "Caleb Bourg", initials: "CB", email: "caleb@example.com" },
      relationshipIds: ["rel-c"],
      timezone,
    });

  it("reads the picked start on the person's clock", () => {
    expect(theirTimeFor(caleb(Some(LONDON)), Some(at("15:15")))).toEqual(Some("9:15 PM for Caleb"));
  });

  it("has nothing without a person, a start, or their zone", () => {
    expect(theirTimeFor(None, Some(at("15:15")))).toEqual(None);
    expect(theirTimeFor(caleb(Some(LONDON)), None)).toEqual(None);
    expect(theirTimeFor(caleb(None), Some(at("15:15")))).toEqual(None);
  });
});
