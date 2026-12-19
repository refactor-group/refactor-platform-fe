"use client";

import { useState } from "react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { AddMemberDialog } from "./add-member-dialog";
import { AddMemberMode } from "@/lib/add-member-dialog-model";
import { None, Some, type Option } from "@/types/option";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { User, UserRoleState, isAdminOrSuperAdmin } from "@/types/user";

/** The open dialog's mode, None while closed. */
export interface AddMemberDialogState {
  mode: Option<AddMemberMode>;
  openFromButton: () => void;
  close: () => void;
}

/** Held above the header's layout switch, so an open dialog survives it. */
export function useAddMemberDialog(request: Option<AddMemberMode>, onDialogClose: () => void): AddMemberDialogState {
  const [mode, setMode] = useState<Option<AddMemberMode>>(None);
  // Each request (a new Some) opens the dialog; None never closes one that's open.
  const [seenRequest, setSeenRequest] = useState<Option<AddMemberMode>>(None);
  if (request !== seenRequest) {
    setSeenRequest(request);
    if (request.some) setMode(request);
  }
  return {
    mode,
    // The link's mode applies to the dialog it opens; the button always starts on Create.
    openFromButton: () => setMode(Some(AddMemberMode.Create)),
    close: () => {
      setMode(None);
      onDialogClose();
    },
  };
}

interface AddMemberButtonProps {
  onClick: () => void;
  /// The button's text, shorter on phones
  label: string;
  /// Below 380px, the button turns into a 44px "+" with this name
  narrowLabel: Option<string>;
}

export function AddMemberButton({ onClick, label, narrowLabel }: AddMemberButtonProps) {
  return (
    <Button
      onClick={onClick}
      className={cn(narrowLabel.some && "max-[379px]:w-11 max-[379px]:px-0 max-[379px]:h-11")}
    >
      <Plus className={cn("mr-2 h-4 w-4", narrowLabel.some && "max-[379px]:mr-0")} />
      {narrowLabel.some ? (
        <>
          <span className="max-[379px]:hidden">{label}</span>
          <span className="sr-only hidden max-[379px]:inline">{narrowLabel.val}</span>
        </>
      ) : (
        label
      )}
    </Button>
  );
}

interface AddMemberDialogHostProps {
  state: AddMemberDialogState;
  onMemberAdded: () => void;
  currentUserRoleState: UserRoleState;
  /// Candidates offered when pre-assigning a coach
  organizationMembers: User[];
  relationships: readonly CoachingRelationshipWithUserNames[];
  /// False hides adding an existing account, which has nothing to offer an
  /// admin of a single organization.
  canAddExistingMembers: boolean;
}

export function AddMemberDialogHost({
  state,
  onMemberAdded,
  currentUserRoleState,
  organizationMembers,
  relationships,
  canAddExistingMembers,
}: AddMemberDialogHostProps) {
  if (state.mode.none) return null;
  return (
    <AddMemberDialog
      onClose={state.close}
      onMemberAdded={onMemberAdded}
      organizationMembers={organizationMembers}
      relationships={relationships}
      canAddExisting={isAdminOrSuperAdmin(currentUserRoleState) && canAddExistingMembers}
      initialMode={state.mode.val}
    />
  );
}
