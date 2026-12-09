import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { TaskWindow } from "@/lib/briefing-window";
import { type Preparation, PreparationKind } from "@/lib/session-readiness";
import { ChangeKind, DoneReason, type PendingChange } from "@/lib/your-tasks-dialog-state";
import {
  actionSubline,
  assigneesText,
  cardLabel,
  emptyLine,
  emptyTitle,
  headline,
  moreText,
  prepareRowText,
  prepareTitle,
  railHeaderLine,
  doneHint,
  rowSummaryParts,
  type SummaryPart,
  rowTime,
  saveErrorMessage,
  statusDurationText,
  topicSaveErrorMessage,
  workThroughLabel,
} from "@/lib/your-tasks-copy";
import { type TaskSessionRow, type TopicsSummary, TopicsSummaryKind } from "@/lib/your-tasks";
import { ItemStatus } from "@/types/general";
import { None, Some } from "@/types/option";
import { createMockEnrichedSession } from "../test-utils";

const CHICAGO = "America/Chicago";
const at = (iso: string) => DateTime.fromISO(iso, { zone: CHICAGO });

const THU_2PM = at("2026-11-19T14:00:00");
const THU_4PM = at("2026-11-19T16:00:00");
const FRI_10AM = at("2026-11-20T10:00:00");

describe("cardLabel", () => {
  it.each([
    [TaskWindow.Today, "Your tasks today"],
    [TaskWindow.ThisWeek, "Your tasks this week"],
  ])("labels %s", (window, label) => {
    expect(cardLabel(window)).toBe(label);
  });
});

describe("headline", () => {
  it.each([
    [TaskWindow.Today, 2, [THU_2PM], "2 due before today's session"],
    [TaskWindow.Today, 3, [THU_2PM, THU_4PM], "3 due before today's sessions"],
    [TaskWindow.ThisWeek, 1, [FRI_10AM], "1 due before Friday's session"],
    [TaskWindow.ThisWeek, 2, [THU_2PM, THU_4PM], "2 due before Thursday's sessions"],
    [TaskWindow.ThisWeek, 4, [THU_2PM, FRI_10AM], "4 due before this week's sessions"],
  ])("%s with %i tasks reads its row", (window, count, starts, text) => {
    expect(headline(window, count, starts)).toEqual(Some(text));
  });

  it.each([TaskWindow.Today, TaskWindow.ThisWeek])("is None in %s with no tasks", (window) => {
    expect(headline(window, 0, [THU_2PM])).toEqual(None);
  });

  it("counts Ready sessions, so one task before two sessions says sessions", () => {
    expect(headline(TaskWindow.Today, 1, [THU_2PM, THU_4PM])).toEqual(Some("1 due before today's sessions"));
  });

  it("names Monday on Sunday", () => {
    expect(headline(TaskWindow.ThisWeek, 1, [at("2026-11-23T10:00:00")])).toEqual(Some("1 due before Monday's session"));
  });
});

describe("empty state", () => {
  it.each([
    [TaskWindow.Today, "Nothing due today"],
    [TaskWindow.ThisWeek, "Nothing else due this week"],
  ])("titles %s", (window, title) => {
    expect(emptyTitle(window)).toBe(title);
  });

  it.each([
    [0, None],
    [1, Some("You're ready for today's session.")],
    [2, Some("You're ready for today's sessions.")],
  ])("Today with %i sessions", (count, line) => {
    expect(emptyLine(TaskWindow.Today, count)).toEqual(line);
  });

  it.each([0, 1, 2])("ThisWeek with %i sessions has no line", (count) => {
    expect(emptyLine(TaskWindow.ThisWeek, count)).toEqual(None);
  });
});

describe("rowTime", () => {
  it("is the time of day today", () => {
    expect(rowTime(TaskWindow.Today, at("2026-11-19T14:30:00"))).toBe("2:30 PM");
  });

  it("is the weekday and time this week", () => {
    expect(rowTime(TaskWindow.ThisWeek, FRI_10AM)).toBe("Fri 10:00 AM");
  });
});

describe("rowSummaryParts", () => {
  const row = (topics: TopicsSummary, count = 0, urgent = false): TaskSessionRow => ({
    session: createMockEnrichedSession(),
    firstTaskId: "prepare:session-1",
    topics,
    actions: { count, urgent },
  });

  const topicCases: [TopicsSummary, string][] = [
    [{ kind: TopicsSummaryKind.NoTopics }, "No topics yet"],
    [{ kind: TopicsSummaryKind.New, count: 1 }, "Review 1 new topic"],
    [{ kind: TopicsSummaryKind.New, count: 3 }, "Review 3 new topics"],
    [{ kind: TopicsSummaryKind.Ready }, "Topics ready"],
  ];

  it.each(topicCases)("states the topics, never urgent: %o", (topics, text) => {
    expect(rowSummaryParts(row(topics, 0, true))).toEqual([{ text, urgent: false, continues: false }]);
  });

  const summaryText = (parts: SummaryPart[]) =>
    parts.map((part, i) => (i === 0 ? "" : part.continues ? " " : " · ") + part.text).join("");

  const combinedCases: [TopicsSummary, number, string][] = [
    [{ kind: TopicsSummaryKind.New, count: 2 }, 2, "Review 2 new topics and 2 actions due"],
    [{ kind: TopicsSummaryKind.New, count: 1 }, 1, "Review 1 new topic and 1 action due"],
    [{ kind: TopicsSummaryKind.NoTopics }, 1, "No topics yet · Review 1 action due"],
    [{ kind: TopicsSummaryKind.Ready }, 2, "Topics ready · Review 2 actions due"],
    [{ kind: TopicsSummaryKind.New, count: 1 }, 0, "Review 1 new topic"],
  ];

  it.each(combinedCases)("uses one Review verb per row: %o with %i action(s)", (topics, count, text) => {
    expect(summaryText(rowSummaryParts(row(topics, count)))).toBe(text);
  });

  it.each([
    [{ kind: TopicsSummaryKind.Ready }, false],
    [{ kind: TopicsSummaryKind.New, count: 2 }, true],
  ] as [TopicsSummary, boolean][])("marks only the actions part urgent: %o", (topics, continues) => {
    const [first, actions] = rowSummaryParts(row(topics, 2, true));
    expect(first.urgent).toBe(false);
    expect(actions).toMatchObject({ urgent: true, continues });
  });
});

describe("moreText", () => {
  it.each([
    [1, "+1 more session"],
    [2, "+2 more sessions"],
  ])("for %i", (count, text) => {
    expect(moreText(count)).toBe(text);
  });
});

describe("workThroughLabel", () => {
  it.each([
    [1, "Work through it"],
    [3, "Work through them"],
  ])("for %i tasks", (count, label) => {
    expect(workThroughLabel(count)).toBe(label);
  });
});

describe("dialog copy", () => {
  const SET: Preparation = { kind: PreparationKind.Set };
  const READY: Preparation = { kind: PreparationKind.Ready };
  const review = (newCount: number): Preparation => ({ kind: PreparationKind.Review, newCount });

  it.each<[string, Preparation, boolean, string]>([
    ["Set", SET, false, "Add topics"],
    ["Review 1", review(1), true, "Review 1 topic"],
    ["Review 3", review(3), true, "Review 3 topics"],
    ["Ready at open, no topics", READY, false, "Add topics"],
    ["Ready at open, with topics", READY, true, "Review topics"],
  ])("rail row for %s", (_, preparation, hasTopics, text) => {
    expect(prepareRowText(preparation, hasTopics)).toBe(text);
  });

  it.each<[Preparation, string]>([
    [SET, "Add topics for Ehab"],
    [review(1), "Review Ehab's 1 topic"],
    [review(2), "Review Ehab's 2 topics"],
    [READY, "Prepare for Ehab"],
  ])("pane title for %o", (preparation, title) => {
    expect(prepareTitle(preparation, "Ehab")).toBe(title);
  });

  it.each([
    [TaskWindow.Today, 2, "Today · 2 remaining"],
    [TaskWindow.Today, 0, "Today · All done"],
    [TaskWindow.ThisWeek, 1, "This week · 1 remaining"],
    [TaskWindow.ThisWeek, 0, "This week · All done"],
  ])("rail header for %s with %i left", (window, remaining, text) => {
    expect(railHeaderLine(window, remaining)).toBe(text);
  });

  it.each<[string, boolean, string]>([
    ["Friday", false, "Action due before Friday's 10:00 AM session with James"],
    ["today", true, "Action due before today's 10:00 AM session with James"],
  ])("action subline for %s", (_, today, text) => {
    expect(actionSubline(FRI_10AM, today, "James")).toBe(text);
  });
});

describe("saveErrorMessage", () => {
  it.each<[string, PendingChange, string]>([
    ["adding the topic", { kind: ChangeKind.MarkPrepared, text: Some("Hiring") }, "Couldn't add the topic"],
    ["marking viewed", { kind: ChangeKind.MarkPrepared, text: None }, "Couldn't mark this prepared"],
    ["a status", { kind: ChangeKind.Status, status: ItemStatus.OnHold }, "Couldn't update the action"],
    ["a due date", { kind: ChangeKind.DueDate, dueBy: FRI_10AM }, "Couldn't change the due date"],
    ["the assignees", { kind: ChangeKind.Assignees, assigneeIds: [] }, "Couldn't change who is assigned"],
    ["marking reviewed", { kind: ChangeKind.MarkReviewed }, "Couldn't mark this reviewed"],
  ])("words %s", (_, change, message) => {
    expect(saveErrorMessage(change)).toBe(message);
  });

  it("words a topic edit separately", () => {
    expect(topicSaveErrorMessage).toBe("Couldn't update the topic");
  });
});

describe("doneHint", () => {
  it.each<[DoneReason, string]>([
    [DoneReason.Prepared, "Prepared."],
    [DoneReason.Reviewed, "Reviewed."],
  ])("reads %s", (reason, text) => {
    expect(doneHint(reason)).toBe(text);
  });
});

describe("assigneesText", () => {
  it.each<[string, boolean, string[], string]>([
    ["the viewer", true, [], "You"],
    ["the other person", false, ["James"], "James"],
    ["both", true, ["James"], "You and James"],
  ])("names %s", (_, viewerAssigned, others, text) => {
    expect(assigneesText(viewerAssigned, others)).toEqual(Some(text));
  });

  it("names nobody when nobody is assigned", () => {
    expect(assigneesText(false, [])).toEqual(None);
  });
});

describe("statusDurationText", () => {
  const NOW = at("2026-08-18T10:00:00");
  const daysAgo = (days: number) => NOW.minus({ days });

  it.each<[number, string]>([
    [0, "since today"],
    [1, "for 1 day"],
    [11, "for 11 days"],
    [30, "for 30 days"],
    [31, "since Jul 18"],
  ])("%i days reads %s", (days, text) => {
    expect(statusDurationText(daysAgo(days), NOW)).toBe(text);
  });

  it("counts calendar days in the user's zone, not UTC", () => {
    const lateLastNight = DateTime.fromISO("2026-08-18T04:30:00Z");
    expect(statusDurationText(lateLastNight, NOW)).toBe("for 1 day");
    const earlyToday = DateTime.fromISO("2026-08-18T05:30:00Z");
    expect(statusDurationText(earlyToday, NOW)).toBe("since today");
  });
});
