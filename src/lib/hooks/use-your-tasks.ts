import { useCallback, useMemo } from "react";
import type { DateTime } from "ts-luxon";
import { nearestEachQuery, useNearestEachCoachingSessions } from "@/lib/api/coaching-sessions";
import {
  useBatchRelationshipActionsGrouped,
  useForgetActionsOnOrganizationChange,
} from "@/lib/api/relationship-actions";
import { KEEP_WHILE_LOADING } from "@/lib/api/swr-options";
import { TaskWindow } from "@/lib/briefing-window";
import { useBriefingSessions } from "@/lib/hooks/use-briefing-sessions";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useWasEverTrue } from "@/lib/hooks/use-was-ever-true";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { utcInstant } from "@/lib/session-window";
import { type Task, type TaskInput, tasksByWindow, windowSessions } from "@/lib/your-tasks";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { None } from "@/types/option";

export enum YourTasksStateKind {
  Loading = "loading",
  Error = "error",
  Loaded = "loaded",
}

export type YourTasksState =
  | { kind: YourTasksStateKind.Loading }
  | { kind: YourTasksStateKind.Error }
  | { kind: YourTasksStateKind.Loaded; input: TaskInput; tasks: Record<TaskWindow, Task[]> };

export interface YourTasks {
  state: YourTasksState;
  /** Refreshes the sessions and the actions. */
  refresh: () => void;
  /** Ticks every 30s, in the user's zone (the briefing's clock). */
  now: DateTime;
}

const LOADING: YourTasksState = { kind: YourTasksStateKind.Loading };
const ERROR: YourTasksState = { kind: YourTasksStateKind.Error };

function windowRelationshipIds(
  sessions: EnrichedCoachingSession[],
  viewerId: Id,
  now: DateTime,
  timezone: string
): Id[] {
  const clock: TaskInput = { sessions, actionsByRelationship: new Map(), history: [], viewerId, now, timezone };
  const inWindows = [TaskWindow.Today, TaskWindow.ThisWeek].flatMap((w) => windowSessions(w, clock));
  return [...new Set(inWindows.map((s) => s.coaching_relationship_id))];
}

function mergeHistory(...lists: CoachingSession[][]): CoachingSession[] {
  return [...new Map(lists.flat().map((s) => [s.id, s])).values()];
}

/** The viewer's tasks for today and this week, from their sessions and assigned actions. */
export function useYourTasks(): YourTasks {
  const viewerId = useAuthStore((s) => s.userId);
  const { currentOrganizationId } = useCurrentOrganization();
  useForgetActionsOnOrganizationChange(currentOrganizationId);
  const timezone = useUserTimezone();
  const briefing = useBriefingSessions();
  const { now, sessions } = briefing;

  const ready = !!viewerId && !!currentOrganizationId;
  const actions = useBatchRelationshipActionsGrouped(ready ? currentOrganizationId : null, {
    assignee: viewerId,
  });

  const relationshipIds = useMemo(
    () => windowRelationshipIds(sessions, viewerId, now, timezone),
    [sessions, viewerId, now, timezone]
  );
  const nearestQuery = ready
    ? nearestEachQuery(viewerId, relationshipIds, utcInstant(now.startOf("hour")))
    : None;
  const nearest = useNearestEachCoachingSessions(nearestQuery, KEEP_WHILE_LOADING);
  // Its key moves hourly; once it has answered, a refetch keeps the kept sessions instead of flashing Loading.
  const nearestAnswered = useWasEverTrue(nearestQuery.some && !nearest.isLoading);

  const history = useMemo(() => mergeHistory(sessions, nearest.sessions), [sessions, nearest.sessions]);
  const { actionsByRelationship } = actions;
  const input = useMemo<TaskInput>(
    () => ({ sessions, actionsByRelationship, history, viewerId, now, timezone }),
    [sessions, actionsByRelationship, history, viewerId, now, timezone]
  );

  const isError = briefing.isError || actions.isError || !!nearest.isError;
  const isLoading = !ready || briefing.isLoading || actions.isLoading || (nearest.isLoading && !nearestAnswered);
  const settled = !isError && !isLoading;
  const state = useMemo<YourTasksState>(() => {
    if (isError) return ERROR;
    if (!settled) return LOADING;
    return { kind: YourTasksStateKind.Loaded, input, tasks: tasksByWindow(input) };
  }, [isError, settled, input]);

  const { refresh: refreshBriefing } = briefing;
  const { refresh: refreshActions } = actions;
  const refresh = useCallback(() => {
    refreshBriefing();
    void refreshActions();
  }, [refreshBriefing, refreshActions]);

  return { state, refresh, now };
}
