"use client";

import { useState } from "react";
import { AddRelationshipDialog } from "@/components/ui/members/add-relationship-dialog";
import { ChangeRelationshipDialog } from "@/components/ui/members/change-relationship-dialog";
import { DeleteAccountDialog } from "@/components/ui/members/list/delete-account-dialog";
import { type MemberIntent, MemberIntentKind } from "@/components/ui/members/list/member-intent";
import { RemoveMemberDialog } from "@/components/ui/members/list/remove-member-dialog";
import type { MemberActions } from "@/components/ui/members/list/use-member-actions";
import type { MemberEntry } from "@/lib/members-list/people";
import type { Id } from "@/types/general";
import { type Option, unwrapOr } from "@/types/option";
import type { User } from "@/types/user";

interface MemberDialogsProps {
  intent: Option<MemberIntent>;
  onClose: () => void;
  entries: ReadonlyMap<Id, MemberEntry>;
  /** Every member, for the Pair dialog's picker. */
  users: User[];
  organizationId: Id;
  organizationName: Option<string>;
  actions: MemberActions;
  onRefresh: () => void;
}

/** The one place the Members page opens a dialog for a person (D2). */
export function MemberDialogs({
  intent,
  onClose,
  entries,
  users,
  organizationId,
  organizationName,
  actions,
  onRefresh,
}: MemberDialogsProps) {
  const [pending, setPending] = useState(false);
  if (intent.none) return null;
  const entry = entries.get(intent.val.personId);
  if (!entry) return null;

  const confirm = async (run: () => Promise<boolean>, closeOnRefusal: boolean) => {
    setPending(true);
    const done = await run();
    setPending(false);
    if (done || closeOnRefusal) onClose();
  };

  switch (intent.val.kind) {
    case MemberIntentKind.Pair:
      return (
        <AddRelationshipDialog
          organizationId={organizationId}
          member={entry.user}
          members={users}
          relationships={entry.relationships}
          onClose={onClose}
          onRelationshipsChanged={onRefresh}
        />
      );
    case MemberIntentKind.ChangeRelationship:
      return (
        <ChangeRelationshipDialog
          organizationId={organizationId}
          member={entry.user}
          relationships={entry.relationships}
          onClose={onClose}
          onRelationshipsChanged={onRefresh}
        />
      );
    case MemberIntentKind.Remove:
      return (
        <RemoveMemberDialog
          name={entry.fullName}
          organizationName={unwrapOr(organizationName, "this organization")}
          pending={pending}
          onConfirm={() => confirm(() => actions.removeFromOrganization(entry), false)}
          onCancel={onClose}
        />
      );
    case MemberIntentKind.Delete:
      // A refusal closes too: its toast carries the next step.
      return (
        <DeleteAccountDialog
          name={entry.fullName}
          pending={pending}
          onConfirm={() => confirm(() => actions.deleteAccount(entry), true)}
          onCancel={onClose}
        />
      );
    default: {
      const _exhaustive: never = intent.val.kind;
      throw new Error(`Unhandled member intent: ${_exhaustive}`);
    }
  }
}
