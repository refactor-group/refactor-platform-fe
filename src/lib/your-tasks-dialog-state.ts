import type { DateTime } from "ts-luxon";
import type { Preparation, PreparationKind } from "@/lib/session-readiness";
import type { ItemStatus } from "@/types/general";
import type { Option } from "@/types/option";

export type OpenPreparation = Exclude<Preparation, { kind: PreparationKind.Ready }>;

export enum StepStateKind {
  Open = "open",
  Saving = "saving",
  Done = "done",
  Failed = "failed",
  Gone = "gone",
}

export enum DoneReason {
  Prepared = "prepared",
  Completed = "completed",
  OnHold = "on_hold",
  Closed = "closed",
  Moved = "moved",
}

export type SettledReason = Exclude<DoneReason, DoneReason.Moved>;

export enum ChangeKind {
  MarkPrepared = "mark_prepared",
  Complete = "complete",
  Status = "status",
  DueDate = "due_date",
}

export enum PrepareStage {
  AddTopic = "add_topic",
  MarkViewed = "mark_viewed",
}

export type PendingChange =
  /** `text`: the add field's pending text. */
  | { kind: ChangeKind.MarkPrepared; stage: PrepareStage; text: Option<string> }
  | { kind: ChangeKind.Complete }
  | { kind: ChangeKind.Status; status: ItemStatus }
  | { kind: ChangeKind.DueDate; dueBy: DateTime };

export type StepState =
  | { kind: StepStateKind.Open }
  /** `acknowledged`: the request succeeded; waiting for live data to agree. */
  | { kind: StepStateKind.Saving; change: PendingChange; acknowledged: boolean }
  | { kind: StepStateKind.Done; reason: SettledReason }
  | { kind: StepStateKind.Done; reason: DoneReason.Moved; movedTo: DateTime }
  | { kind: StepStateKind.Failed; change: PendingChange }
  | { kind: StepStateKind.Gone };

export type DoneStepState = Extract<StepState, { kind: StepStateKind.Done }>;
