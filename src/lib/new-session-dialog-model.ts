import type { DateTime } from "ts-luxon";
import type { PickerPerson } from "@/components/ui/person-picker";
import type { StepDialogLead, StepRailItem } from "@/components/ui/step-dialog";
import type { SummaryPart } from "@/components/ui/step-summary";
import type { RequestableCoach } from "@/lib/coaching-session-request";
import type { ScheduleData } from "@/lib/hooks/use-schedule-data";
import { movePerson, moveStart, relationshipPerson } from "@/lib/move-draft";
import type { PersonEntry } from "@/lib/people";
import { type PersonCalendar, personClash } from "@/lib/person-calendar";
import {
  type OccurrenceInput,
  type Resolution,
  busyBesides,
  lastOccurrence,
  lastSessionText,
  occurrenceCount,
  resolveDays,
  usualFor,
} from "@/lib/schedule-draft";
import {
  type BusyClash,
  type BusySession,
  type Cadence,
  type MeetingLink,
  type MoveScope,
  type RepeatChoice,
  type Slot,
  StepKind,
  type UsualSlot,
  type WorkingHours,
  overlapping,
} from "@/lib/scheduling";
import {
  busyPersonName,
  calendarLine,
  currentlyLine,
  firstNameOf,
  overlapsNewLine,
  overlapsNewLines,
  personClashLine,
  requestedLine,
  resolveSubline,
  theirTimeLine,
} from "@/lib/scheduling-copy";
import { pendingRequest } from "@/lib/move-request";
import { sessionStartIn } from "@/lib/session-window";
import { suggestedTimes } from "@/lib/suggested-times";
import type { NewSessionRequest } from "@/lib/stores/new-session-dialog-store";
import type { Id } from "@/types/general";
import type { Organization } from "@/types/organization";
import { type Option, None, Some } from "@/types/option";
import { Frequency, type RecurrenceEnd, type Weekday } from "@/types/recurrence";

export const UNRESOLVED: Resolution = { kind: "unresolved" };

export type WhoState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "empty" }
  | { kind: "ready"; people: PickerPerson[] };

/** Which org to schedule in. Only this dialog sees the pick; the app's current org stays. */
export interface OrganizationChoice {
  options: { id: Id; name: string }[];
  selectedId: Id;
  onChange: (organizationId: Id) => void;
}

/** The user's own coaches, whom they ask rather than schedule. */
export interface CoachChoice {
  coaches: RequestableCoach[];
  onPick: (relationshipId: Id) => void;
}

export interface WhoModel {
  /** None unless the user is in more than one org. */
  organization: Option<OrganizationChoice>;
  coaches: Option<CoachChoice>;
  state: WhoState;
  selectedId: Option<Id>;
  onSelect: (userId: Id) => void;
}

export interface WhenModel {
  month: DateTime;
  today: DateTime;
  day: Option<DateTime>;
  busy: BusySession[];
  dayBusy: BusySession[];
  clash: Option<BusyClash>;
  suggestions: DateTime[];
  time: Option<string>;
  /** The picked start on the other person's clock, when it reads differently. */
  theirTime: Option<string>;
  /** What their calendar says about the day or time. */
  personLine: Option<string>;
  minutes: number;
  tooltips: boolean;
  onSelectDay: (day: DateTime) => void;
  onMonthChange: (month: DateTime) => void;
  onTimeChange: (time: string) => void;
  onMinutesChange: (minutes: number) => void;
}

export interface AppliesToModel {
  scope: MoveScope;
  /** The series' rule once it has loaded, or why only this session can change. */
  subline: Option<string>;
  /** False when the series couldn't load. */
  followingAvailable: boolean;
  onScopeChange: (scope: MoveScope) => void;
}

export interface RepeatModel {
  repeat: RepeatChoice;
  /** Offers "Doesn't repeat". */
  optional: boolean;
  /** The series' rule is still loading, so nothing can be changed against the defaults. */
  locked: boolean;
  byWeekdays: Weekday[];
  lockedWeekday: Weekday;
  /** What each end option starts at when chosen. */
  defaultEnd: { count: number; until: string };
  /** The series' own rhythm when no standard choice matches it. */
  seriesCadence: Option<Cadence>;
  error: Option<string>;
  /** When a counted series' last session falls, as text. */
  lastSession: Option<string>;
  /** The zone the repeat keeps its clock time in; None when editing a series kept in another zone, which the backend may keep. */
  keepsTimeIn: Option<string>;
  onRepeatChange: (cadence: Option<Cadence>) => void;
  onWeekdaysChange: (days: Weekday[]) => void;
  onEndChange: (end: RecurrenceEnd) => void;
}

export interface ResolveModel {
  subline: string;
  movable: boolean;
  /** The new time overlaps more than one session. */
  several: boolean;
  newStart: DateTime;
  days: { day: DateTime; past: boolean }[];
  selectedDay: DateTime;
  suggestions: DateTime[];
  time: Option<string>;
  /** How the shown day or the chosen time stands with both calendars. */
  line: Option<string>;
  resolution: Resolution;
  onSelectDay: (day: DateTime) => void;
  onTimeChange: (time: string) => void;
  onKeep: () => void;
}

export interface SummaryModel {
  userId: Id;
  initials: string;
  firstName: string;
  count: number;
  /** "Tue, Jan 12 at 10:00 AM · 45 min · Weekly". */
  detail: Option<string>;
  meeting: MeetingLink;
}

/** Who the session is with, when that can't be changed. */
export interface FixedPersonModel {
  userId: Id;
  initials: string;
  fullName: string;
  /** When the session being moved is, or the time asked for. */
  detail: string;
  /** The new time they've asked for, while that's unanswered. */
  requested: Option<string>;
}

export interface NewSessionDialogModel {
  title: string;
  fixedPerson: Option<FixedPersonModel>;
  step: StepKind;
  rail: StepRailItem[];
  /** The rail's place on a phone. */
  sheetSummary: SummaryPart[][];
  position: { index: number; total: number };
  onPrev: Option<() => void>;
  onNext: Option<() => void>;
  lead: StepDialogLead;
  summary: Option<SummaryModel>;
  /** This and following only: "Move this and following sessions to Tuesdays, 2:00 PM". */
  moves: Option<string>;
  who: WhoModel;
  when: WhenModel;
  appliesTo: AppliesToModel;
  repeat: RepeatModel;
  resolve: Option<ResolveModel>;
}

/** How an overlap is being settled; a different clash, start or length starts over. */
export interface ResolveDraft {
  clashId: Id;
  newStartMs: number;
  minutes: number;
  day: DateTime;
  resolution: Resolution;
}

export function startAt(day: Option<DateTime>, time: Option<string>): Option<DateTime> {
  if (day.none || time.none) return None;
  const [hour, minute] = time.val.split(":").map(Number);
  return Some(day.val.set({ hour, minute, second: 0, millisecond: 0 }));
}

/** The orgs someone can schedule in, by name; archived ones can't take new sessions. */
export function organizationOptions(organizations: readonly Organization[]): OrganizationChoice["options"] {
  return organizations
    .filter((o) => !o.archived_at)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** `coaches` are the shown organization's. */
export function coachChoice(
  request: NewSessionRequest,
  organizationId: Id,
  coaches: RequestableCoach[],
  onClose: () => void
): Option<CoachChoice> {
  if (request.kind !== "schedule" || request.ask.none || coaches.length === 0) return None;
  const { onAsk, organizationId: askedIn } = request.ask.val;
  if (askedIn !== organizationId) return None;
  return Some({
    coaches,
    onPick: (relationshipId) => {
      onClose();
      onAsk(relationshipId);
    },
  });
}

export function whoState(data: ScheduleData): WhoState {
  switch (data.people.kind) {
    case "loading":
    case "error":
      return data.people;
    case "loaded":
      return data.people.entries.length === 0 ? { kind: "empty" } : { kind: "ready", people: data.people.picker };
    default: {
      const _exhaustive: never = data.people;
      throw new Error(`Unhandled people state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function peopleEntries(data: ScheduleData): PersonEntry[] {
  return data.people.kind === "loaded" ? data.people.entries : [];
}

export function entryFor(data: ScheduleData, personId: Option<Id>): Option<PersonEntry> {
  if (personId.none) return None;
  const entry = peopleEntries(data).find((e) => e.person.userId === personId.val);
  return entry ? Some(entry) : None;
}

export function personEntry(request: NewSessionRequest, personId: Option<Id>, data: ScheduleData): Option<PersonEntry> {
  switch (request.kind) {
    case "schedule":
      return entryFor(data, personId);
    case "move":
      return movePerson(request.session, data.userId, peopleEntries(data));
    case "answer":
      return relationshipPerson(request.asked.coaching_relationship_id, Some(request.requester), peopleEntries(data));
    default: {
      const _exhaustive: never = request;
      throw new Error(`Unhandled new session request: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function theirTimeFor(entry: Option<PersonEntry>, start: Option<DateTime>): Option<string> {
  if (entry.none || start.none || entry.val.timezone.none) return None;
  return theirTimeLine(start.val, entry.val.timezone.val, entry.val.person.firstName);
}

export function usualOf(data: ScheduleData, entry: Option<PersonEntry>): Option<UsualSlot> {
  return entry.some ? usualFor(entry.val.relationshipIds, data.known, data.now, data.timezone) : None;
}

export function repeatChoice(repeating: boolean, cadence: Cadence, end: RecurrenceEnd): RepeatChoice {
  return repeating ? { kind: "repeat", ...cadence, end } : { kind: "none" };
}

/** The Repeat step's standard choices. */
export const STANDARD_CADENCES: readonly Cadence[] = [
  { frequency: Frequency.Weekly, interval: 1 },
  { frequency: Frequency.Biweekly, interval: 1 },
  { frequency: Frequency.Monthly, interval: 1 },
];

export function sameCadence(a: Cadence, b: Cadence): boolean {
  return a.frequency === b.frequency && a.interval === b.interval;
}

/** A series' rhythm the standard choices can't show, offered as a choice of its own. */
export function seriesCadenceOf(repeat: Option<Cadence>): Option<Cadence> {
  if (repeat.none) return None;
  const { frequency, interval } = repeat.val;
  return STANDARD_CADENCES.some((c) => sameCadence(c, repeat.val)) ? None : Some({ frequency, interval });
}

function occurrenceInput(
  { frequency, interval, end }: Extract<RepeatChoice, { kind: "repeat" }>,
  start: DateTime,
  byWeekdays: Weekday[],
  displayZone: string
): OccurrenceInput {
  return { start, frequency, interval, byWeekdays, end, untilZone: displayZone };
}

/** `start` and `byWeekdays` as the rule's zone has them; an end date is a day of `displayZone`. */
export function createsCount(
  repeat: RepeatChoice,
  start: Option<DateTime>,
  byWeekdays: Weekday[],
  displayZone: string
): number {
  if (repeat.kind === "none") return 1;
  if (repeat.end.kind === "count") return repeat.end.count;
  return start.some ? occurrenceCount(occurrenceInput(repeat, start.val, byWeekdays, displayZone)) : 1;
}

/** `start` and `byWeekdays` as the rule's zone has them; the date is shown in `displayZone`. */
export function lastSessionOf(
  repeat: RepeatChoice,
  start: Option<DateTime>,
  byWeekdays: Weekday[],
  displayZone: string
): Option<string> {
  if (repeat.kind === "none" || start.none) return None;
  const last = lastOccurrence(occurrenceInput(repeat, start.val, byWeekdays, displayZone));
  return last.some ? Some(lastSessionText(last.val.setZone(displayZone), start.val.setZone(displayZone))) : None;
}

export function summaryOf(
  entry: PersonEntry,
  { count, detail, meeting }: Pick<SummaryModel, "count" | "detail" | "meeting">
): SummaryModel {
  const { userId, initials, firstName } = entry.person;
  return { userId, initials, firstName, count, detail, meeting };
}

export interface LeadInput {
  last: boolean;
  hint: Option<string>;
  label: string;
  error: Option<string>;
  submitting: boolean;
  onConfirm: () => void;
}

export function leadFor({ last, hint, label, error, submitting, onConfirm }: LeadInput): StepDialogLead {
  if (!last) return { kind: "none" };
  if (hint.some) return { kind: "hint", text: hint.val };
  return { kind: "confirm", label, disabled: error.some, pending: submitting, onConfirm };
}

interface ResolveInput {
  clash: BusyClash;
  start: DateTime;
  minutes: number;
  /** The other session, when the user coaches its relationship. */
  movable: boolean;
  draft: ResolveDraft;
  busy: BusySession[];
  /** The overlapped session's other person. */
  calendar: PersonCalendar;
  coachStarts: DateTime[];
  hours: WorkingHours;
  now: DateTime;
  onChange: (draft: ResolveDraft) => void;
}

/** The other person's calendar first; the viewer's own overlap only informs. */
function resolveLine(chosen: Option<Slot>, day: DateTime, calendar: PersonCalendar, firstName: string, own: BusySession[]): Option<string> {
  const theirs = calendarLine(calendar.calendarOn(day), firstName);
  if (chosen.none) return theirs;
  const clash = personClashLine(personClash(chosen.val, calendar.busy), firstName);
  const lines = [
    ...(theirs.some ? [theirs.val] : clash.some ? [clash.val] : []),
    ...(overlapping(chosen.val, own).length > 0 ? ["You have another session then."] : []),
  ];
  return lines.length > 0 ? Some(lines.join(" ")) : None;
}

export function resolveModel(input: ResolveInput): ResolveModel {
  const { clash, start, minutes, movable, draft, busy, calendar, coachStarts, hours, now, onChange } = input;
  const { session } = clash;
  const { day, resolution } = draft;
  const several = clash.others.length > 0;
  const own = busyBesides(session, { start, minutes }, busy);
  const length = session.end.diff(session.start, "minutes").minutes;
  const chosen = "start" in resolution ? Some(resolution.start) : None;
  const time = chosen.some ? Some(chosen.val.toFormat("HH:mm")) : None;
  const resolutionAt = (on: DateTime, at: Option<string>): Resolution => {
    const moveTo = startAt(Some(on), at);
    if (moveTo.none) return resolution;
    return { kind: moveTo.val <= now ? "passed" : "move", start: moveTo.val };
  };
  return {
    subline: several
      ? overlapsNewLines([session, ...clash.others])
      : movable
        ? resolveSubline(session)
        : overlapsNewLine(session),
    movable,
    several,
    newStart: start,
    days: resolveDays(session.start, now),
    selectedDay: day,
    suggestions: movable
      ? suggestedTimes({
          day,
          minutes: length,
          usual: Some({ weekday: session.start.weekday, minute: session.start.hour * 60 + session.start.minute }),
          coachStarts,
          own,
          calendar,
          hours,
          now,
        })
      : [],
    time,
    line: resolveLine(
      chosen.some ? Some({ start: chosen.val, minutes: length }) : None,
      day,
      calendar,
      firstNameOf(busyPersonName(session)),
      own
    ),
    resolution,
    onSelectDay: (picked) => onChange({ ...draft, day: picked, resolution: resolutionAt(picked, time) }),
    onTimeChange: (typed) => onChange({ ...draft, resolution: resolutionAt(day, Some(typed)) }),
    onKeep: () => onChange({ ...draft, resolution: { kind: "keep" } }),
  };
}

export function draftFor(
  clash: Option<BusyClash>,
  newSlot: { start: DateTime; minutes: number },
  saved: Option<ResolveDraft>
): Option<ResolveDraft> {
  if (clash.none) return None;
  const { session } = clash.val;
  const key = { clashId: session.id, newStartMs: newSlot.start.toMillis(), minutes: newSlot.minutes };
  const same =
    saved.some &&
    saved.val.clashId === key.clashId &&
    saved.val.newStartMs === key.newStartMs &&
    saved.val.minutes === key.minutes;
  if (same) return saved;
  return Some({ ...key, day: session.start.startOf("day"), resolution: UNRESOLVED });
}

/** The draft a request opens on; a move starts at its drop target or the session itself, as if already picked. */
export interface InitialDraft {
  day: Option<DateTime>;
  month: Option<DateTime>;
  time: Option<string>;
  minutes: Option<number>;
  whenTouched: boolean;
  step: StepKind;
  person: Option<Id>;
}

export function initialDraft(request: NewSessionRequest, timezone: string): InitialDraft {
  switch (request.kind) {
    case "schedule":
      return {
        day: request.date.some ? Some(request.date.val.startOf("day")) : None,
        month: None,
        time: None,
        minutes: None,
        whenTouched: false,
        step: StepKind.Who,
        person: request.person,
      };
    case "move": {
      const { day, time } = moveStart(request.session, request.target, timezone);
      return {
        day: Some(day),
        month: Some(day.startOf("month")),
        time: Some(time),
        minutes: Some(request.session.duration_minutes),
        whenTouched: true,
        step: request.target.some ? StepKind.Resolve : StepKind.When,
        person: None,
      };
    }
    case "answer": {
      const day = sessionStartIn(request.asked.requested_start, timezone).startOf("day");
      return {
        day: Some(day),
        month: Some(day.startOf("month")),
        time: None,
        minutes: Some(request.asked.duration_minutes),
        whenTouched: false,
        step: StepKind.When,
        person: None,
      };
    }
    default: {
      const _exhaustive: never = request;
      throw new Error(`Unhandled new session request: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** None while the person is still being chosen. */
export function fixedPersonOf(
  request: NewSessionRequest,
  entry: Option<PersonEntry>,
  { timezone, now }: { timezone: string; now: DateTime }
): Option<FixedPersonModel> {
  if (entry.none) return None;
  const { userId, initials, fullName } = entry.val.person;
  const person = { userId, initials, fullName };
  const requestedAt = (start: string) => requestedLine(sessionStartIn(start, timezone));
  switch (request.kind) {
    case "schedule":
      return None;
    case "move": {
      const { session } = request;
      const pending = pendingRequest({ session, now, isCancelled: false });
      return Some({
        ...person,
        detail: currentlyLine(sessionStartIn(session.date, timezone)),
        requested: pending.some ? Some(requestedAt(pending.val.requested_start)) : None,
      });
    }
    case "answer":
      return Some({ ...person, detail: requestedAt(request.asked.requested_start), requested: None });
    default: {
      const _exhaustive: never = request;
      throw new Error(`Unhandled new session request: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
