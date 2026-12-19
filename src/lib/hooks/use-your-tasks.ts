import { useCallback, useMemo, useState } from "react";
import type { DateTime } from "ts-luxon";
import { nearestEachQuery, useNearestEachCoachingSessions } from "@/lib/api/coaching-sessions";
import { useUserActionsByRelationship } from "@/lib/api/user-actions";
import { KEEP_WHILE_LOADING } from "@/lib/api/swr-options";
import { TaskWindow } from "@/lib/briefing-window";
import { useBriefingSessions } from "@/lib/hooks/use-briefing-sessions";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useHasLoadedOnce } from "@/lib/hooks/use-has-loaded-once";
import { useProfileTimezone, useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { utcInstant } from "@/lib/session-window";
import { type Task, type TaskInput, tasksByWindow, windowSessions } from "@/lib/your-tasks";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { None, Some } from "@/types/option";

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
  /** Refreshes the sessions, the actions, and the previous sessions. */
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
  const clock: TaskInput = { sessions, actionsByRelationship: new Map(), history: [], viewerId, now, timezone, dueZone: timezone };
  const inWindows = [TaskWindow.Today, TaskWindow.ThisWeek].flatMap((w) => windowSessions(w, clock));
  return [...new Set(inWindows.map((s) => s.coaching_relationship_id))].sort();
}

function coversAll(covered: Id[], ids: Id[]): boolean {
  return ids.every((id) => covered.includes(id));
}

/** The relationship ids whose previous sessions the kept /nearest data holds. */
function useCoveredRelationshipIds(queried: Id[], isLoading: boolean): Id[] {
  const [covered, setCovered] = useState<Id[]>([]);
  const changed = queried.length !== covered.length || !coversAll(covered, queried);
  if (!isLoading && changed) setCovered(queried);
  return covered;
}

/** The last Loaded state in `scope`, so tasks can hold on it while their history loads or a refetch fails. */
function useLastLoaded(scope: string, state: YourTasksState): YourTasksState {
  const [last, setLast] = useState({ scope, state: LOADING });
  if (state.kind === YourTasksStateKind.Loaded && (state !== last.state || scope !== last.scope)) {
    setLast({ scope, state });
  }
  if (state.kind === YourTasksStateKind.Loaded) return state;
  return last.scope === scope ? last.state : LOADING;
}

export function mergeHistory(...lists: CoachingSession[][]): CoachingSession[] {
  return [...new Map(lists.flat().map((s) => [s.id, s])).values()];
}

/** The viewer's tasks for today and this week, from their sessions and each one's Due-tab actions. */
export function useYourTasks(): YourTasks {
  const viewerId = useAuthStore((s) => s.userId);
  const { currentOrganizationId } = useCurrentOrganization();
  const timezone = useUserTimezone();
  const dueZone = useProfileTimezone();
  const briefing = useBriefingSessions();
  const { now, sessions } = briefing;

  const ready = !!viewerId && !!currentOrganizationId;
  const scope = `${viewerId}:${currentOrganizationId}`;
  const relationshipIds = useMemo(
    () => windowRelationshipIds(sessions, viewerId, now, timezone),
    [sessions, viewerId, now, timezone]
  );
  const actions = useUserActionsByRelationship(ready ? Some(viewerId) : None, relationshipIds, KEEP_WHILE_LOADING);
  // Its key moves with the window's relationships; a refetch after the first load keeps the last lists.
  const actionsLoadedOnce = useHasLoadedOnce(scope, ready, actions.isLoading);
  const nearestQuery = ready
    ? nearestEachQuery(viewerId, relationshipIds, utcInstant(now.startOf("hour")))
    : None;
  const nearest = useNearestEachCoachingSessions(nearestQuery, KEEP_WHILE_LOADING);
  // Its key moves hourly; a refetch after the first load keeps the kept sessions.
  const nearestLoadedOnce = useHasLoadedOnce(scope, nearestQuery.some, nearest.isLoading);
  const coveredIds = useCoveredRelationshipIds(nearestQuery.some ? relationshipIds : [], nearest.isLoading);
  const historyComplete = !nearest.isLoading || coversAll(coveredIds, relationshipIds);

  const history = useMemo(() => mergeHistory(sessions, nearest.sessions), [sessions, nearest.sessions]);
  const { actionsByRelationship } = actions;
  const actionsComplete = !actions.isLoading || relationshipIds.every((id) => actionsByRelationship.has(id));
  const complete = historyComplete && actionsComplete;
  const input = useMemo<TaskInput>(
    () => ({ sessions, actionsByRelationship, history, viewerId, now, timezone, dueZone }),
    [sessions, actionsByRelationship, history, viewerId, now, timezone, dueZone]
  );

  const isError = briefing.isError || actions.isError || !!nearest.isError;
  const isLoading =
    !ready || briefing.isLoading || (actions.isLoading && !actionsLoadedOnce) || (nearest.isLoading && !nearestLoadedOnce);
  const settled = !isError && !isLoading;
  const computed = useMemo<YourTasksState>(() => {
    if (!settled || !complete) return LOADING;
    return { kind: YourTasksStateKind.Loaded, input, tasks: tasksByWindow(input) };
  }, [settled, complete, input]);
  const lastLoaded = useLastLoaded(scope, computed);
  const errorState = lastLoaded.kind === YourTasksStateKind.Loaded ? lastLoaded : ERROR;
  // Without a new relationship's previous session or actions, its tasks would be wrong until they land.
  const state = isError ? errorState : settled && !complete ? lastLoaded : computed;

  const { refresh: refreshBriefing } = briefing;
  const { refresh: refreshActions } = actions;
  const { refresh: refreshNearest } = nearest;
  const refresh = useCallback(() => {
    refreshBriefing();
    void refreshActions();
    void refreshNearest();
  }, [refreshBriefing, refreshActions, refreshNearest]);

  return { state, refresh, now };
}
