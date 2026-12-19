"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AddMemberButton, AddMemberDialogHost, useAddMemberDialog } from "@/components/ui/members/add-member-button";
import { activityCellState } from "@/components/ui/members/list/activity-cell";
import { AllPeopleView, type MemberRowContext } from "@/components/ui/members/list/all-people-view";
import { MemberDialogs } from "@/components/ui/members/list/member-dialogs";
import type { MemberIntent } from "@/components/ui/members/list/member-intent";
import { MembersListHeader } from "@/components/ui/members/list/members-list-header";
import { MembersListPanel, type MembersPanelState } from "@/components/ui/members/list/members-list-panel";
import { MembersPager } from "@/components/ui/members/list/members-pager";
import { RelationshipView } from "@/components/ui/members/list/relationship-view";
import { useMemberActions } from "@/components/ui/members/list/use-member-actions";
import { useMembersView } from "@/components/ui/members/list/use-members-view";
import type { AddMemberMode } from "@/lib/add-member-dialog-model";
import { useMemberActivity, type MemberActivityState } from "@/lib/api/organizations/user-activity";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useCurrentUserRole } from "@/lib/hooks/use-current-user-role";
import { useNow } from "@/lib/hooks/use-now";
import { countLine, noMatchCopy } from "@/lib/members-list/copy";
import {
  countMatches,
  filterHierarchy,
  filterPeople,
  isFiltering,
  memberMatcher,
  roleCounts,
  RoleFilter,
} from "@/lib/members-list/filter";
import { buildHierarchy } from "@/lib/members-list/hierarchy";
import { pageMembers } from "@/lib/members-list/paging";
import { entriesInOrder, memberEntries, type MemberEntry } from "@/lib/members-list/people";
import { MembersView } from "@/lib/members-list/view";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { toast } from "@/lib/toast";
import { prefersReducedMotion } from "@/lib/utils/motion";
import { type CoachingRelationshipWithUserNames, coachesAnyone } from "@/types/coaching-relationship";
import { None, type Option, Some } from "@/types/option";
import {
  canAddExistingMembers,
  isAdminOrSuperAdmin,
  sortUsersAlphabetically,
  type User,
} from "@/types/user";
import type { Id } from "@/types/general";
import type { UserSession } from "@/types/user-session";

interface MembersListProps {
  users: User[];
  relationships: CoachingRelationshipWithUserNames[];
  userSession: UserSession;
  onRefresh: () => void;
  isLoading: boolean;
  loadFailed: boolean;
  /** Opens the AddMemberDialog in this mode. */
  openAddMemberDialog: Option<AddMemberMode>;
  onAddMemberDialogClose: () => void;
}

/** The Members page: header, controls, the panel in the chosen view, and the dialogs host. */
export function MembersList({
  users,
  relationships,
  userSession,
  onRefresh,
  isLoading,
  loadFailed,
  openAddMemberDialog,
  onAddMemberDialogClose,
}: MembersListProps) {
  const { setIsACoach, isACoach } = useAuthStore((state) => state);
  const viewerRole = useCurrentUserRole();
  const { currentOrganization, currentOrganizationId } = useCurrentOrganization();
  const activity = useMemberActivity(currentOrganizationId);
  const now = useNow(60_000);
  const { hydrated, view, setView } = useMembersView(userSession.id);

  const [query, setQuery] = useState("");
  const [role, setRole] = useState(RoleFilter.All);
  const [intent, setIntent] = useState<Option<MemberIntent>>(None);
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(new Set());
  const [page, setPage] = useState(0);
  const panel = useRef<HTMLDivElement>(null);

  const canAddMembers = isACoach || isAdminOrSuperAdmin(viewerRole);
  const addMemberDialog = useAddMemberDialog(openAddMemberDialog, onAddMemberDialogClose);
  const actions = useMemberActions(currentOrganizationId, onRefresh, (next) => setIntent(Some(next)));
  useActivityFailureToast(activity);

  useEffect(() => {
    setIsACoach(coachesAnyone(relationships));
  }, [relationships, setIsACoach]);

  const entries = useMemo(
    () => memberEntries(users, relationships, currentOrganizationId, userSession.id),
    [users, relationships, currentOrganizationId, userSession.id]
  );
  const counts = useMemo(() => roleCounts(entries), [entries]);
  const hierarchy = useMemo(() => buildHierarchy(entries, userSession.id), [entries, userSession.id]);
  const match = memberMatcher(query, role);
  const filtering = isFiltering(query, role);
  const matches = countMatches(entries, match);
  const people = pageMembers(filterPeople(entriesInOrder(entries), match), entries.size, page);

  const toggleGroup = (head: Id) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(head)) next.add(head);
      return next;
    });

  const rowContext: MemberRowContext = {
    entries,
    activityOf: (entry: MemberEntry) => activityCellState(activity, entry.user, now),
    viewerRole,
    actions,
    onIntent: (next) => setIntent(Some(next)),
  };

  // Each change starts over on the first page.
  const changeView = (next: MembersView) => {
    setView(next);
    setPage(0);
  };
  const changeRole = (next: RoleFilter) => {
    setRole(next);
    setPage(0);
  };
  const changeQuery = (next: string) => {
    setQuery(next);
    setPage(0);
  };
  const clearFilters = () => {
    changeQuery("");
    changeRole(RoleFilter.All);
  };

  const turnPage = (index: number) => {
    setPage(index);
    scrollPanelTopIntoView(panel.current);
  };

  const panelState = membersPanelState({
    loading: isLoading || !hydrated,
    loadFailed,
    noMatch: filtering && matches === 0,
    query,
    role,
  });

  return (
    <div className="space-y-6">
      <MembersListHeader
        countLine={
          countShown(panelState) && currentOrganization && currentOrganization.name !== ""
            ? Some(
                countLine({
                  organization: currentOrganization.name,
                  total: entries.size,
                  invited: countMatches(entries, (e) => e.invite !== "active"),
                  matches: filtering ? Some(matches) : None,
                })
              )
            : None
        }
        view={view}
        onViewChange={changeView}
        role={role}
        roleCounts={counts}
        onRoleChange={changeRole}
        query={query}
        onQueryChange={changeQuery}
        addMember={
          canAddMembers
            ? Some((label: string, narrowLabel: Option<string>) => (
                <AddMemberButton label={label} narrowLabel={narrowLabel} onClick={addMemberDialog.openFromButton} />
              ))
            : None
        }
      />
      <MembersListPanel
        ref={panel}
        state={panelState}
        view={view}
        onRetry={onRefresh}
        onClearFilters={clearFilters}
        footer={
          view === MembersView.AllPeople && people.kind === "paged"
            ? Some(
                <MembersPager
                  labels={people.labels}
                  current={people.current}
                  rangeLabel={people.rangeLabel}
                  onPage={turnPage}
                />
              )
            : None
        }
      >
        {view === MembersView.Relationship && (
          <RelationshipView
            hierarchy={filterHierarchy(hierarchy, entries, match)}
            collapsed={collapsed}
            onToggle={toggleGroup}
            filtering={filtering}
            {...rowContext}
          />
        )}
        {view === MembersView.AllPeople && (
          <AllPeopleView rows={people.rows} {...rowContext} />
        )}
      </MembersListPanel>
      <MemberDialogs
        intent={intent}
        onClose={() => setIntent(None)}
        entries={entries}
        users={users}
        organizationId={currentOrganizationId}
        organizationName={currentOrganization ? Some(currentOrganization.name) : None}
        actions={actions}
        onRefresh={onRefresh}
      />
      {canAddMembers && (
        <AddMemberDialogHost
          state={addMemberDialog}
          onMemberAdded={onRefresh}
          currentUserRoleState={viewerRole}
          organizationMembers={sortUsersAlphabetically(users, userSession.id)}
          relationships={relationships}
          canAddExistingMembers={canAddExistingMembers(userSession.roles)}
        />
      )}
    </div>
  );
}

interface PanelInputs {
  loading: boolean;
  loadFailed: boolean;
  noMatch: boolean;
  query: string;
  role: RoleFilter;
}

function membersPanelState({ loading, loadFailed, noMatch, query, role }: PanelInputs): MembersPanelState {
  if (loading) return { kind: "loading" };
  if (loadFailed) return { kind: "failed" };
  if (noMatch) return { kind: "noMatch", copy: noMatchCopy(query, role) };
  return { kind: "ready" };
}

/** The count only describes a list that is showing. */
function countShown(state: MembersPanelState): boolean {
  switch (state.kind) {
    case "ready":
    case "noMatch":
      return true;
    case "loading":
    case "failed":
      return false;
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled members panel state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** Only when the top has scrolled up under the app header. */
function scrollPanelTopIntoView(panel: HTMLDivElement | null) {
  if (!panel || panel.getBoundingClientRect().top >= APP_HEADER_HEIGHT) return;
  panel.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

const APP_HEADER_HEIGHT = 56;

const NO_RETRY = () => {};

/** One toast while activity is failing; its stable id stops SWR's revalidation from stacking more. */
function useActivityFailureToast(activity: MemberActivityState) {
  const { kind } = activity;
  const retry = activity.kind === "failed" ? activity.retry : NO_RETRY;
  useEffect(() => {
    if (kind !== "failed") return;
    toast.error("Member activity did not load.", {
      id: "member-activity-failed",
      action: { label: "Try again", onClick: retry },
    });
  }, [kind, retry]);
}
