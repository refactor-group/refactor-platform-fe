"use client";

import { useEffect, useMemo, useState } from "react";
import { AddMemberButton } from "@/components/ui/members/add-member-button";
import { activityCellState } from "@/components/ui/members/list/activity-cell";
import { AllPeopleView } from "@/components/ui/members/list/all-people-view";
import { MemberDialogs } from "@/components/ui/members/list/member-dialogs";
import type { MemberIntent } from "@/components/ui/members/list/member-intent";
import { MembersListHeader } from "@/components/ui/members/list/members-list-header";
import { MembersListPanel, type MembersPanelState } from "@/components/ui/members/list/members-list-panel";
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
  filterPeople,
  isFiltering,
  memberMatcher,
  roleCounts,
  RoleFilter,
} from "@/lib/members-list/filter";
import { entriesInOrder, memberEntries, type MemberEntry } from "@/lib/members-list/people";
import { MembersView } from "@/lib/members-list/view";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { toast } from "@/lib/toast";
import { type CoachingRelationshipWithUserNames, coachesAnyone } from "@/types/coaching-relationship";
import { None, type Option, Some } from "@/types/option";
import {
  canAddExistingMembers,
  isAdminOrSuperAdmin,
  sortUsersAlphabetically,
  type User,
} from "@/types/user";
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
  const match = memberMatcher(query, role);
  const filtering = isFiltering(query, role);
  const matches = countMatches(entries, match);

  const clearFilters = () => {
    setQuery("");
    setRole(RoleFilter.All);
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
          currentOrganization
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
        onViewChange={setView}
        role={role}
        roleCounts={counts}
        onRoleChange={setRole}
        query={query}
        onQueryChange={setQuery}
        addMember={
          (isACoach || isAdminOrSuperAdmin(viewerRole)) && (
            <AddMemberButton
              onMemberAdded={onRefresh}
              openAddMemberDialog={openAddMemberDialog}
              onDialogClose={onAddMemberDialogClose}
              currentUserRoleState={viewerRole}
              organizationMembers={sortUsersAlphabetically(users, userSession.id)}
              relationships={relationships}
              canAddExistingMembers={canAddExistingMembers(userSession.roles)}
            />
          )
        }
      />
      <MembersListPanel state={panelState} view={view} onRetry={onRefresh} onClearFilters={clearFilters}>
        {view === MembersView.AllPeople && (
          <AllPeopleView
            rows={filterPeople(entriesInOrder(entries), match)}
            entries={entries}
            activityOf={(entry: MemberEntry) => activityCellState(activity, entry.user, now)}
            viewerRole={viewerRole}
            actions={actions}
            onIntent={(next) => setIntent(Some(next))}
          />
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
