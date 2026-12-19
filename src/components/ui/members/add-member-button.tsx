"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { AddMemberDialog } from "./add-member-dialog";
import { AddMemberMode } from "@/lib/add-member-dialog-model";
import { None, type Option } from "@/types/option";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { User, UserRoleState, isAdminOrSuperAdmin } from "@/types/user";

interface AddMemberButtonProps {
  onMemberAdded: () => void;
  /// Opens the AddMemberDialog in this mode
  openAddMemberDialog: Option<AddMemberMode>;
  onDialogClose: () => void;
  currentUserRoleState: UserRoleState;
  /// Candidates offered when pre-assigning a coach
  organizationMembers?: User[];
  relationships: readonly CoachingRelationshipWithUserNames[];
  /// False hides adding an existing account, which has nothing to offer an
  /// admin of a single organization.
  canAddExistingMembers: boolean;
  /// The button's text, shorter on phones
  label: string;
}

export function AddMemberButton({
  onMemberAdded,
  openAddMemberDialog,
  onDialogClose,
  currentUserRoleState,
  organizationMembers,
  relationships,
  canAddExistingMembers,
  label,
}: AddMemberButtonProps) {
  const [open, setOpen] = useState(false);
  // The link's mode applies to the dialog it opens; the button always starts on Create.
  const [mode, setMode] = useState(AddMemberMode.Create);

  // Each request (a new Some) opens the dialog; None never closes one that's open.
  const [seenRequest, setSeenRequest] = useState<Option<AddMemberMode>>(None);
  if (openAddMemberDialog !== seenRequest) {
    setSeenRequest(openAddMemberDialog);
    if (openAddMemberDialog.some) {
      setMode(openAddMemberDialog.val);
      setOpen(true);
    }
  }

  const openFromButton = () => {
    setMode(AddMemberMode.Create);
    setOpen(true);
  };

  return (
    <>
      <Button onClick={openFromButton}>
        <Plus className="mr-2 h-4 w-4" />
        {label}
      </Button>
      {open && (
        <AddMemberDialog
          onClose={() => {
            setOpen(false);
            onDialogClose();
          }}
          onMemberAdded={onMemberAdded}
          organizationMembers={organizationMembers ?? []}
          relationships={relationships}
          canAddExisting={isAdminOrSuperAdmin(currentUserRoleState) && canAddExistingMembers}
          initialMode={mode}
        />
      )}
    </>
  );
}
