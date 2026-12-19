import { MemberList } from "./member-list";
import { AddMemberButton } from "./add-member-button";
import type { AddMemberMode } from "@/lib/add-member-dialog-model";
import type { Option } from "@/types/option";
import {
  User,
  canAddExistingMembers,
  isAdminOrSuperAdmin,
  sortUsersAlphabetically,
} from "@/types/user";
import { CoachingRelationshipWithUserNames, coachesAnyone } from "@/types/coaching-relationship";
import { UserSession } from "@/types/user-session";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { useCurrentUserRole } from "@/lib/hooks/use-current-user-role";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useEffect } from "react";
import { useMemberActivity } from "@/lib/api/organizations/user-activity";
import { useNow } from "@/lib/hooks/use-now";
import { memberActivitySummary } from "@/lib/member-activity-copy";
import { None, Some } from "@/types/option";

interface MemberContainerProps {
  users: User[];
  relationships: CoachingRelationshipWithUserNames[];
  userSession: UserSession;
  onRefresh: () => void;
  isLoading: boolean;
  openAddMemberDialog: Option<AddMemberMode>;
  onAddMemberDialogClose: () => void;
}

export function MemberContainer({
  users,
  relationships,
  userSession,
  onRefresh,
  isLoading,
  /// Opens the AddMemberDialog in this mode
  openAddMemberDialog,
  onAddMemberDialogClose,
}: MemberContainerProps) {
  const { setIsACoach, isACoach } = useAuthStore((state) => state);
  const currentUserRoleState = useCurrentUserRole();
  const { currentOrganization, currentOrganizationId } = useCurrentOrganization();
  const isAdmin = isAdminOrSuperAdmin(currentUserRoleState);
  const activityByUser = useMemberActivity(currentOrganizationId, isAdmin);
  const now = useNow(60_000);

  // Check if current user is a coach in ANY relationship
  useEffect(() => {
    setIsACoach(coachesAnyone(relationships));
  }, [relationships, setIsACoach]);

  // Sort users: current user first, then alphabetically by name
  const displayUsers = sortUsersAlphabetically(users, userSession.id);

  if (isLoading) {
    return (
      <div className="py-4 text-center text-muted-foreground">Loading...</div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-2xl font-semibold">Members</h3>
          {currentOrganization && (
            <p className="text-sm text-muted-foreground">
              of {currentOrganization.name}
            </p>
          )}
        </div>
        {(isACoach || isAdminOrSuperAdmin(currentUserRoleState)) && (
          <AddMemberButton
            onMemberAdded={onRefresh}
            openAddMemberDialog={openAddMemberDialog}
            onDialogClose={onAddMemberDialogClose}
            currentUserRoleState={currentUserRoleState}
            organizationMembers={displayUsers}
            relationships={relationships}
            canAddExistingMembers={canAddExistingMembers(userSession.roles)}
          />
        )}
      </div>
      <MemberList
        users={displayUsers}
        relationships={relationships}
        onRefresh={onRefresh}
        currentUserId={userSession.id}
        currentUserRoleState={currentUserRoleState}
        activityOf={
          activityByUser.some
            ? Some((user: User) => memberActivitySummary(user, activityByUser.val, now))
            : None
        }
      />
    </div>
  );
}
