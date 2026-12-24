import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { type CalendarState, busyToAvoid, personClash, unnamedBusy } from "@/lib/person-calendar";
import { personLine } from "@/lib/scheduling-copy";
import { type Option, None, Some } from "@/types/option";

const ZONE = "America/Chicago";
const at = (iso: string) => DateTime.fromISO(iso, { zone: ZONE });
const block = (start: string, end: string) => ({ start: at(start).toUTC(), end: at(end).toUTC() });
const DAY = at("2026-08-18");
/** 2:30 to 3:20 PM, and 11:30 PM to 12:30 AM. */
const BUSY = unnamedBusy(
  "jim",
  [block("2026-08-18T14:30", "2026-08-18T15:20"), block("2026-08-18T23:30", "2026-08-19T00:30")],
  ZONE
);

describe("personClash", () => {
  it.each([
    ["starts with a block", "2026-08-18T14:30", 50, "atStart"],
    ["starts inside one", "2026-08-18T15:00", 60, "atStart"],
    ["starts as one ends", "2026-08-18T15:20", 60, "none"],
    ["ends as one starts", "2026-08-18T13:30", 60, "none"],
    ["runs into one", "2026-08-18T14:00", 45, "runsInto"],
    ["spans one", "2026-08-18T14:00", 120, "runsInto"],
    ["starts after midnight inside one", "2026-08-19T00:15", 30, "atStart"],
    ["runs past the evening into one", "2026-08-18T23:00", 60, "runsInto"],
  ])("%s", (_, start, minutes, clash) => {
    expect(personClash({ start: at(start), minutes }, BUSY)).toBe(clash);
  });

  it("is atStart when it starts inside one block and runs into another", () => {
    const two = unnamedBusy("jim", [block("2026-08-18T09:00", "2026-08-18T10:00"), block("2026-08-18T10:15", "2026-08-18T11:00")], ZONE);
    expect(personClash({ start: at("2026-08-18T09:30"), minutes: 60 }, two)).toBe("atStart");
  });
});

describe("unnamedBusy", () => {
  it("keeps a block read twice once, and two people's ids apart", () => {
    const same = block("2026-08-18T14:30", "2026-08-18T15:20");
    const jim = unnamedBusy("jim", [same, same], ZONE);
    expect(jim).toHaveLength(1);
    expect(jim[0].start.zoneName).toBe(ZONE);
    expect(jim[0].id).not.toBe(unnamedBusy("ann", [same], ZONE)[0].id);
  });
});

const calendar = (kind: CalendarState["kind"]) => ({ busy: BUSY, calendarOn: () => ({ kind }) });

it.each<[CalendarState["kind"], Option<unknown>]>([
  ["checking", None],
  ["known", Some(BUSY)],
  ["failed", Some([])],
  ["unknown", Some([])],
  ["notRead", Some([])],
])("busyToAvoid for a calendar that's %s", (kind, avoided) => {
  expect(busyToAvoid(calendar(kind), DAY)).toEqual(avoided);
});

describe("personLine", () => {
  const line = (kind: CalendarState["kind"], start: Option<DateTime>) =>
    personLine({ calendar: calendar(kind), firstName: "Jim", day: DAY, start, minutes: 60 });

  it.each<[CalendarState["kind"], Option<string>]>([
    ["checking", Some("Checking Jim's calendar…")],
    ["failed", Some("Couldn't check Jim's calendar.")],
    ["unknown", Some("Jim's busy times aren't known this far ahead.")],
    ["notRead", None],
    ["known", None],
  ])("with a calendar that's %s, before a time is picked", (kind, said) => {
    expect(line(kind, None)).toEqual(said);
  });

  it("says how a picked time clashes, only once the calendar is known", () => {
    expect(line("known", Some(at("2026-08-18T14:30")))).toEqual(Some("Jim is busy then."));
    expect(line("known", Some(at("2026-08-18T14:00")))).toEqual(
      Some("This will overlap with a time Jim is not available.")
    );
    expect(line("known", Some(at("2026-08-18T10:00")))).toEqual(None);
    expect(line("failed", Some(at("2026-08-18T14:30")))).toEqual(Some("Couldn't check Jim's calendar."));
  });
});
