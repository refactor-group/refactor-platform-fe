import { useRef, useState } from "react";
import { UserApi, useUserMutation } from "@/lib/api/organizations/users";
import {
  coachingHistoryMessage,
  lastOrganizationAdminMessage,
  organizationArchivedMessage,
  roleChangeInvalidMessage,
  userBelongsToMultipleOrganizationsMessage,
} from "@/lib/api/organization-errors";
import type { MemberEntry } from "@/lib/members-list/people";
import { toast } from "@/lib/toast";
import { type Id, isForbiddenError, PERMISSION_DENIED_MESSAGE } from "@/types/general";
import { Role } from "@/types/user";
import { type MemberIntent, MemberIntentKind } from "@/components/ui/members/list/member-intent";

export interface MemberActions {
  changeRole(entry: MemberEntry, role: Role): Promise<void>;
  /** True while a role change for this person is in flight; guards a double click. */
  rolePending(personId: Id): boolean;
  resendInvite(entry: MemberEntry): Promise<void>;
  /** Resolves true once removed, so the dialog can close. */
  removeFromOrganization(entry: MemberEntry): Promise<boolean>;
  deleteAccount(entry: MemberEntry): Promise<boolean>;
}

export function useMemberActions(
  organizationId: Id,
  onRefresh: () => void,
  open: (intent: MemberIntent) => void
): MemberActions {
  const { deleteNested, removeFromOrganization, updateRole } = useUserMutation(organizationId);
  // The ref guards calls made before a re-render; the state drives the UI.
  const inFlight = useRef(new Set<Id>());
  const [pendingRoles, setPendingRoles] = useState<ReadonlySet<Id>>(new Set());

  const setRolePending = (personId: Id, pending: boolean) => {
    if (pending) inFlight.current.add(personId);
    else inFlight.current.delete(personId);
    setPendingRoles(new Set(inFlight.current));
  };

  const changeRole = async (entry: MemberEntry, role: Role) => {
    if (inFlight.current.has(entry.id)) return;
    setRolePending(entry.id, true);
    try {
      await updateRole(organizationId, entry.id, role);
      toast.success(
        `${entry.fullName} is ${role === Role.Admin ? "now" : "no longer"} an organization Admin`
      );
    } catch (error) {
      console.error("Error changing member role:", error);
      const lastAdmin = lastOrganizationAdminMessage(error);
      if (lastAdmin) {
        toast.error(lastAdmin);
        return;
      }
      toast.error(
        organizationArchivedMessage(error) ??
          roleChangeInvalidMessage(error) ??
          (isForbiddenError(error) ? PERMISSION_DENIED_MESSAGE : "Error changing member role")
      );
    } finally {
      setRolePending(entry.id, false);
    }
  };

  const resendInvite = async (entry: MemberEntry) => {
    try {
      await UserApi.resendInvite(organizationId, entry.id);
      toast.success(`Invitation resent to ${entry.email}`);
      onRefresh();
    } catch (err) {
      console.error("Error resending invitation:", err);
      toast.error(
        isForbiddenError(err) ? PERMISSION_DENIED_MESSAGE : "Couldn't resend the invitation"
      );
    }
  };

  const removeMember = async (entry: MemberEntry) => {
    try {
      await removeFromOrganization(organizationId, entry.id);
      toast.success(`${entry.fullName} removed from this organization`);
      onRefresh();
      return true;
    } catch (error) {
      console.error("Error removing member from organization:", error);
      toast.error(
        lastOrganizationAdminMessage(error) ??
          organizationArchivedMessage(error) ??
          (isForbiddenError(error)
            ? PERMISSION_DENIED_MESSAGE
            : "Error removing member from this organization")
      );
      return false;
    }
  };

  const deleteAccount = async (entry: MemberEntry) => {
    try {
      await deleteNested(organizationId, entry.id);
      toast.success("Member deleted");
      onRefresh();
      return true;
    } catch (error) {
      const history = coachingHistoryMessage(error, entry.fullName);
      if (history !== null) {
        toast.error(history, {
          action: {
            label: "Remove from organization",
            onClick: () => open({ kind: MemberIntentKind.Remove, personId: entry.id }),
          },
        });
        return false;
      }
      console.error("Error deleting member:", error);
      toast.error(
        userBelongsToMultipleOrganizationsMessage(error) ??
          organizationArchivedMessage(error) ??
          (isForbiddenError(error) ? PERMISSION_DENIED_MESSAGE : "Error deleting member")
      );
      return false;
    }
  };

  return {
    changeRole,
    rolePending: (personId) => pendingRoles.has(personId),
    resendInvite,
    removeFromOrganization: removeMember,
    deleteAccount,
  };
}
