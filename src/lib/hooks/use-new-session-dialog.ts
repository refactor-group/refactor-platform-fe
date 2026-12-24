"use client";

import { useState } from "react";
import type { DateTime } from "ts-luxon";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { useOrganizationList } from "@/lib/api/organizations";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { DEFAULT_REPEAT_COUNT, type RepeatPrefill, useDialogRecurrence } from "@/lib/hooks/use-dialog-recurrence";
import { usePersonBusyTimes } from "@/lib/hooks/use-person-busy-times";
import { type SeriesLoad, useScheduleData } from "@/lib/hooks/use-schedule-data";
import { useProfileTimezone, useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { type SessionPlan, useScheduleSubmit } from "@/lib/hooks/use-schedule-submit";
import { useWorkingHours } from "@/lib/hooks/use-working-hours";
import {
  followingMoves,
  moveChanged,
  moveHint,
  moveRail,
  seriesRepeatFrom,
  startMoved,
  storedEndOf,
} from "@/lib/move-draft";
import { isWith, otherParticipantInSession } from "@/lib/participants";
import type { PersonEntry } from "@/lib/people";
import { busyToAvoid, freedBy, withoutSessions } from "@/lib/person-calendar";
import {
  type NewSessionDialogModel,
  type ResolveDraft,
  UNRESOLVED,
  coachChoice,
  createsCount,
  draftFor,
  entryFor,
  fixedPersonOf,
  initialDraft,
  lastSessionOf,
  leadFor,
  organizationOptions,
  personEntry,
  repeatChoice,
  resolveModel,
  seriesCadenceOf,
  startAt,
  summaryOf,
  theirTimeFor,
  usualOf,
  whoState,
} from "@/lib/new-session-dialog-model";
import { busySessions, clashFor, prefillWhen, ruleZoneError, scheduleHint, scheduleRail } from "@/lib/schedule-draft";
import { seriesSlotStart, sessionStartIn } from "@/lib/session-window";
import { suggestedTimes } from "@/lib/suggested-times";
import {
  MoveScope,
  StepKind,
  type StepMode,
  busyOn,
  currentStep,
  meetingProvider,
  nextStep,
  overlapping,
  prevStep,
  stepOrder,
  stepPosition,
} from "@/lib/scheduling";
import {
  busyPersonName,
  durationText,
  followingMoveLine,
  moveSubmitLabel,
  moveTitle,
  personLine,
  rhythmLabel,
  scheduleSubmitLabel,
  seriesRuleLine,
} from "@/lib/scheduling-copy";
import { pickedTimeText, sheetSummary } from "@/lib/sheet-summary";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { NewSessionRequest } from "@/lib/stores/new-session-dialog-store";
import { canScheduleNowIn } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type CoachingSessionSeriesWithSessions, ruleIn, weekdaysIn } from "@/types/coaching-session-series";
import type { Id } from "@/types/general";
import { type Option, None, Some, unwrapOr } from "@/types/option";
import { validateRecurrence, weekdayFromLuxon } from "@/types/recurrence";

const DEFAULT_UNTIL_WEEKS = 8;

function untilAfter(start: DateTime): string {
  return start.plus({ weeks: DEFAULT_UNTIL_WEEKS }).toFormat("yyyy-MM-dd");
}

function repeatPrefill(
  moving: Option<EnrichedCoachingSession>,
  series: Option<CoachingSessionSeriesWithSessions>,
  timezone: string
): Option<RepeatPrefill> {
  if (moving.none || series.none) return None;
  const slot = seriesSlotStart(moving.val, timezone);
  const here = { ...series.val, rule: ruleIn(series.val.rule, slot, timezone) };
  return Some({ repeat: seriesRepeatFrom(here, moving.val), weekday: weekdayFromLuxon(slot.weekday) });
}

const SERIES_FAILED_LINE = "Couldn't load the series, so only this session can change.";

/** `seriesLoad` is the moved session's series; none for a one-off. */
export function useNewSessionDialog(
  request: NewSessionRequest,
  seriesLoad: SeriesLoad,
  onClose: () => void
): NewSessionDialogModel {
  const series = seriesLoad.kind === "loaded" ? Some(seriesLoad.series) : None;
  const seriesFailed = seriesLoad.kind === "error";
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  const zone = useUserTimezone();
  const ruleZone = useProfileTimezone();
  const [initial] = useState(() => initialDraft(request, zone));
  const moving = request.kind === "move" ? Some(request.session) : None;
  const asked = request.kind === "answer" ? Some(request.asked) : None;
  const [personId, setPersonId] = useState<Option<Id>>(initial.person);
  const [presetPending, setPresetPending] = useState(initial.person.some);
  const { currentOrganizationId } = useCurrentOrganization();
  const [chosenOrganizationId, setChosenOrganizationId] = useState<Option<Id>>(None);
  const { organizations } = useOrganizationList(useAuthStore((state) => state.userId));
  const options = organizationOptions(organizations);
  // The header's org may be archived, so not offered; start on one that is.
  const startingOrganizationId =
    options.length === 0 || options.some((o) => o.id === currentOrganizationId) ? currentOrganizationId : options[0].id;
  const pickedOrganizationId = unwrapOr(chosenOrganizationId, startingOrganizationId);
  const organizationId = asked.some ? asked.val.organization_id : pickedOrganizationId;
  const [day, setDay] = useState(initial.day);
  const [month, setMonth] = useState(initial.month);
  const [time, setTime] = useState(initial.time);
  const [whenTouched, setWhenTouched] = useState(initial.whenTouched);
  /** The usual start, until both calendars can say whether it's free. */
  const [usualStart, setUsualStart] = useState<Option<DateTime>>(None);
  const [chosenMinutes, setChosenMinutes] = useState(initial.minutes);
  const [step, setStep] = useState<StepKind>(initial.step);
  const [repeating, setRepeating] = useState(false);
  const [savedResolve, setSavedResolve] = useState<Option<ResolveDraft>>(None);
  const [scope, setScope] = useState(request.kind === "move" ? request.scope : MoveScope.This);
  const inSeries = moving.some && moving.val.coaching_session_series_id.some;
  // A series that couldn't load can only have this session moved.
  const effectiveScope = seriesFailed ? MoveScope.This : scope;
  const following = inSeries && effectiveScope === MoveScope.Following;
  const repeatOn = moving.some ? following : repeating;

  const data = useScheduleData({ month, selected: day }, organizationId);
  const { now, timezone } = data;
  // The session being moved never counts as busy.
  const busy = moving.some ? data.busy.filter((b) => b.id !== moving.val.id) : data.busy;
  const { submitting, submit } = useScheduleSubmit(onClose);
  const hours = useWorkingHours();
  const minutes = chosenMinutes.some ? chosenMinutes.val : data.defaultMinutes;
  const start = startAt(day, time);
  const entry = personEntry(request, personId, data);
  const personName = entry.some ? Some(entry.val.person.fullName) : None;
  // Resolve shows no month, and may offer the time the session is leaving.
  const shownMonth =
    step === StepKind.Resolve && moving.some ? sessionStartIn(moving.val.date, timezone) : data.month;
  const calendar = usePersonBusyTimes(
    entry.some
      ? Some({ userId: entry.val.person.userId, exceptSessionId: moving.some ? Some(moving.val.id) : None })
      : None,
    Some({ shown: shownMonth, picked: unwrapOr(day, data.month) }),
    now
  );
  const sharedWith = (userId: Id) => {
    const ids = new Set(data.busySource.filter((s) => isWith(s, data.userId, userId)).map((s) => s.id));
    return busy.filter((b) => ids.has(b.id));
  };
  const theirs = day.some ? busyToAvoid(calendar, day.val) : None;
  const startWeekday = day.some ? weekdayFromLuxon(day.val.weekday) : null;
  const prefill = repeatPrefill(moving, series, zone);
  const recurrence = useDialogRecurrence({
    enabled: repeatOn,
    startWeekday,
    timezone,
    prefill,
  });
  const cadence = { frequency: recurrence.frequency, interval: recurrence.interval };
  const repeat = repeatChoice(repeatOn, cadence, recurrence.end);
  // The backend expands a rule in the profile zone, so the dialog walks it there.
  const ruleStart = start.some ? Some(start.val.setZone(ruleZone)) : None;
  const zoneError =
    repeatOn && start.some
      ? ruleZoneError({ ...cadence, byWeekdays: recurrence.byWeekdays, start: start.val, displayZone: timezone, ruleZone })
      : None;
  const recurrenceError = repeatOn
    ? validateRecurrence({
        frequency: recurrence.frequency,
        interval: recurrence.interval,
        byWeekdays: recurrence.byWeekdays,
        end: recurrence.end,
        start: start.some ? start.val : null,
        startWeekday,
        timezone,
        monthDay: ruleStart.some ? ruleStart.val.day : undefined,
      })
    : null;
  const error: Option<string> = zoneError.some ? zoneError : recurrenceError ? Some(recurrenceError) : None;
  const ruleWeekdays = start.some
    ? weekdaysIn(recurrence.byWeekdays, start.val, timezone, ruleZone)
    : recurrence.byWeekdays;

  const changed = moving.some && moveChanged(moving.val, { start, minutes }, timezone);
  // Only the first session of a series is checked.
  const clash = start.some ? clashFor({ start: start.val, minutes }, busy, theirs, hours) : None;
  const clashSession = clash.some ? Some(clash.val.session) : None;
  const resolveDraft = start.some ? draftFor(clash, { start: start.val, minutes }, savedResolve) : None;
  const resolution = resolveDraft.some ? resolveDraft.val.resolution : UNRESOLVED;
  const other = clash.some ? data.busySource.find((s) => s.id === clash.val.session.id) : undefined;
  // Moving one of several overlapped sessions wouldn't clear the time, so several can only be kept.
  const several = clash.some && clash.val.others.length > 0;
  // Only a session the viewer may reschedule can move.
  const movable = !several && other?.relationship !== undefined && canScheduleNowIn(other.relationship);
  const overlap = { clash: clashSession, keepOnly: !movable, several, resolution };

  // A drop onto a taken slot opens on Resolve; hold it there until the busy read can find the overlap.
  const awaitingClash = initial.step === StepKind.Resolve && data.availability.kind === "loading";
  const mode: StepMode = moving.some
    ? { kind: "move", appliesTo: inSeries, following }
    : { kind: asked.some ? "answer" : "schedule" };
  const order = stepOrder(mode, clash.some || awaitingClash);
  const current = currentStep(order, step);
  const overlapped =
    other && movable && current === StepKind.Resolve ? otherParticipantInSession(other, data.userId) : None;
  const overlappedTimes = usePersonBusyTimes(
    other && overlapped.some ? Some({ userId: overlapped.val.id, exceptSessionId: Some(other.id) }) : None,
    clash.some
      ? Some({ shown: clash.val.session.start.startOf("week"), picked: clash.val.session.start.endOf("week") })
      : None,
    now
  );
  // Moving one session onto another with the same person frees the first one's time for them too.
  const swapping = moving.some && overlapped.some && isWith(moving.val, data.userId, overlapped.val.id);
  const overlappedCalendar = swapping
    ? withoutSessions(
        overlappedTimes,
        busySessions([moving.val], data.userId, timezone).flatMap((session) => freedBy(session, calendar))
      )
    : overlappedTimes;
  const next = nextStep(order, current);
  const prev = prevStep(order, current);

  const planFor = ({ person, relationshipIds }: PersonEntry, at: DateTime): SessionPlan => {
    const moveOther =
      clash.some && other && resolution.kind === "move"
        ? Some({ session: other, personName: busyPersonName(clash.val.session), start: resolution.start })
        : None;
    if (moving.some) {
      const moved = {
        session: moving.val,
        personName: person.fullName,
        start: at,
        startMoved: startMoved(moving.val, at, timezone),
        minutes,
        moveOther,
      };
      const seriesId = moving.val.coaching_session_series_id;
      if (!following || seriesId.none || repeat.kind !== "repeat") return { kind: "move", ...moved };
      const { frequency, interval, end } = repeat;
      return {
        kind: "following",
        ...moved,
        seriesId: seriesId.val,
        frequency,
        interval,
        end,
        byWeekdays: recurrence.byWeekdays,
        timezone,
        ruleZone,
        storedEnd: series.some ? storedEndOf(series.val.rule.recurrence) : None,
      };
    }
    return {
      kind: "schedule",
      relationshipId: asked.some ? asked.val.coaching_relationship_id : relationshipIds[0],
      settles: asked.some ? Some(asked.val.id) : None,
      personName: person.fullName,
      start: at,
      minutes,
      provider: meetingProvider(data.meeting),
      repeat,
      byWeekdays: recurrence.byWeekdays,
      timezone,
      ruleZone,
      moveOther,
    };
  };

  const moves: Option<string> =
    moving.some &&
    following &&
    prefill.some &&
    start.some &&
    repeat.kind === "repeat" &&
    followingMoves({
      anchor: moving.val,
      start: start.val,
      rule: { ...cadence, byWeekdays: recurrence.byWeekdays, current: prefill.val.repeat },
      timezone,
    })
      ? Some(followingMoveLine(cadence, recurrence.byWeekdays, start.val))
      : None;

  const confirm = () => {
    if (entry.none || start.none || error.some) return;
    submit(planFor(entry.val, start.val));
  };

  const organizationChoice =
    options.length > 1
      ? Some({
          options,
          selectedId: organizationId,
          onChange: (id: Id) => {
            setChosenOrganizationId(Some(id));
            setPersonId(None);
            setUsualStart(None);
          },
        })
      : None;

  const prefillFor = (userId: Id) => {
    if (whenTouched || request.kind !== "schedule") return;
    const usual = usualOf(data, entryFor(data, Some(userId)));
    const when = prefillWhen({ requested: request.date, usual, now });
    setDay(when.day);
    setTime(None);
    setUsualStart(when.start);
    if (when.day.some) setMonth(Some(when.day.val.startOf("month")));
  };

  const selectPerson = (userId: Id) => {
    setPresetPending(false);
    setPersonId(Some(userId));
    prefillFor(userId);
  };

  // A preset person gets the same prefill as a pick, once their usual slot can be read.
  if (presetPending && personId.some && data.knownReady && data.availability.kind !== "loading") {
    setPresetPending(false);
    prefillFor(personId.val);
  }

  if (usualStart.some && theirs.some && data.availability.kind !== "loading") {
    setUsualStart(None);
    const taken = overlapping({ start: usualStart.val, minutes }, [...busy, ...theirs.val]);
    if (taken.length === 0) setTime(Some(usualStart.val.toFormat("HH:mm")));
  }

  // The viewer's own choice; a usual time still being checked no longer fills in.
  const touchWhen = () => {
    setWhenTouched(true);
    setUsualStart(None);
  };

  const rail = moving.some
    ? moveRail({ order, step, start, changed, scope: effectiveScope, repeat, ...overlap })
    : scheduleRail({ order, step, personName, start, repeat, ...overlap });

  return {
    title: moving.some ? moveTitle(following) : "New session",
    fixedPerson: fixedPersonOf(request, entry, data),
    step: current,
    rail,
    sheetSummary: sheetSummary({ steps: rail, day, start, minutes, repeat, unmoved: moving.some && !changed, onEdit: setStep }),
    position: stepPosition(order, step),
    onPrev: prev.some ? Some(() => setStep(prev.val)) : None,
    onNext: next.some ? Some(() => setStep(next.val)) : None,
    lead: leadFor({
      last: next.none,
      hint: moving.some
        ? moveHint({
            changed,
            following,
            seriesLoading: seriesLoad.kind === "loading",
            availability: data.availability,
            ...overlap,
          })
        : scheduleHint({ personName, personFixed: asked.some, start, availability: data.availability, ...overlap }),
      label: moving.some ? moveSubmitLabel(following) : scheduleSubmitLabel(repeat),
      error,
      submitting,
      onConfirm: confirm,
    }),
    summary:
      entry.some && moving.none
        ? Some(
            summaryOf(entry.val, {
              count: createsCount(repeat, ruleStart, ruleWeekdays, timezone),
              detail: start.some
                ? Some([pickedTimeText({ day, start }), durationText(minutes), rhythmLabel(repeat)].join(" · "))
                : None,
              meeting: data.meeting,
            })
          )
        : None,
    moves,
    who: {
      organization: organizationChoice,
      coaches: coachChoice(request, organizationId, data.coaches, onClose),
      state: whoState(data),
      selectedId: personId,
      onSelect: selectPerson,
    },
    appliesTo: {
      scope: effectiveScope,
      subline: seriesFailed
        ? Some(SERIES_FAILED_LINE)
        : series.some && personName.some && moving.some
          ? Some(
              seriesRuleLine(
                personName.val,
                ruleIn(series.val.rule, seriesSlotStart(moving.val, zone), zone).recurrence
              )
            )
          : None,
      followingAvailable: !seriesFailed,
      onScopeChange: setScope,
    },
    when: {
      month: data.month,
      today: now,
      day,
      busy,
      dayBusy: day.some ? busyOn(busy, day.val, None) : [],
      clash,
      // Until both calendars are read, a taken time would be offered as free.
      suggestions: day.some && data.availability.kind !== "loading"
        ? suggestedTimes({
            day: day.val,
            minutes,
            usual: usualOf(data, entry),
            coachStarts: data.coachStarts,
            own: busy,
            calendar,
            hours,
            now,
          })
        : [],
      time,
      theirTime: theirTimeFor(entry, start),
      personLine:
        entry.some && day.some
          ? personLine({ calendar, firstName: entry.val.person.firstName, day: day.val, start, minutes, shared: sharedWith(entry.val.person.userId) })
          : None,
      minutes,
      tooltips: desktop,
      onSelectDay: (picked) => {
        touchWhen();
        setDay(Some(picked));
      },
      onMonthChange: (shown) => setMonth(Some(shown)),
      onTimeChange: (value) => {
        touchWhen();
        setTime(Some(value));
      },
      onMinutesChange: (value) => setChosenMinutes(Some(value)),
    },
    repeat: {
      repeat,
      optional: moving.none,
      locked: following && seriesLoad.kind === "loading",
      byWeekdays: recurrence.byWeekdays,
      lockedWeekday: startWeekday ?? weekdayFromLuxon(now.weekday),
      defaultEnd: { count: DEFAULT_REPEAT_COUNT, until: untilAfter(start.some ? start.val : now) },
      seriesCadence: seriesCadenceOf(prefill.some ? Some(prefill.val.repeat) : None),
      error,
      lastSession: lastSessionOf(repeat, ruleStart, ruleWeekdays, timezone),
      keepsTimeIn: following && series.some && series.val.rule.timezone !== ruleZone ? None : Some(ruleZone),
      onRepeatChange: (choice) => {
        setRepeating(choice.some);
        if (choice.some) recurrence.setCadence(choice.val);
      },
      onWeekdaysChange: recurrence.setByWeekdays,
      onEndChange: recurrence.setEnd,
    },
    resolve:
      clash.some && start.some && resolveDraft.some
        ? Some(
            resolveModel({
              clash: clash.val,
              start: start.val,
              minutes,
              movable,
              draft: resolveDraft.val,
              busy,
              calendar: overlappedCalendar,
              coachStarts: data.coachStarts,
              hours,
              now,
              onChange: (draft) => setSavedResolve(Some(draft)),
            })
          )
        : None,
  };
}
