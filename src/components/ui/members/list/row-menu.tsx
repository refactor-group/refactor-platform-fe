"use client";

import { useMemo, type ReactNode } from "react";
import {
  ArrowLeftRight,
  MoreHorizontal,
  Send,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type MemberIntent, MemberIntentKind } from "@/components/ui/members/list/member-intent";
import type { MemberActions } from "@/components/ui/members/list/use-member-actions";
import { memberOf } from "@/lib/add-relationship-dialog-model";
import { hasChangeableRelationship } from "@/lib/change-relationship-dialog-model";
import type { MemberEntry } from "@/lib/members-list/people";
import { isAdminOrSuperAdmin, Role, type UserRoleState } from "@/types/user";

interface RowMenuProps {
  entry: MemberEntry;
  viewerRole: UserRoleState;
  actions: MemberActions;
  onIntent: (intent: MemberIntent) => void;
}

/** The ⋯ menu, for admins and super admins only. */
export function RowMenu({ entry, viewerRole, actions, onIntent }: RowMenuProps) {
  const canChangeRelationship = useMemo(
    () => hasChangeableRelationship(memberOf(entry.user), entry.relationships),
    [entry]
  );
  if (!isAdminOrSuperAdmin(viewerRole)) return null;

  const intent = (kind: MemberIntentKind) => () => onIntent({ kind, personId: entry.id });
  const rolePending = actions.rolePending(entry.id);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Actions for ${entry.fullName}`}
          className="text-faint hover:text-ink-2 max-md:h-11 max-md:w-11 max-sm:-mr-3 [&_svg]:size-[18px]"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[288px] p-1.5">
        {entry.invite === "expired" && (
          <RowMenuItem icon={Send} onSelect={() => void actions.resendInvite(entry)}>
            Resend invitation
          </RowMenuItem>
        )}
        <RowMenuItem icon={UserPlus} onSelect={intent(MemberIntentKind.Pair)}>
          Pair with other member
        </RowMenuItem>
        {entry.relationships.length > 0 && (
          <RowMenuItem
            icon={ArrowLeftRight}
            disabled={!canChangeRelationship}
            onSelect={intent(MemberIntentKind.ChangeRelationship)}
          >
            Change relationship type
          </RowMenuItem>
        )}
        <RoleItem entry={entry} disabled={rolePending} onChange={(role) => actions.changeRole(entry, role)} />
        {!entry.isSelf && (
          <>
            <DropdownMenuSeparator className="-mx-0.5 bg-hairline" />
            <RowMenuItem icon={UserMinus} onSelect={intent(MemberIntentKind.Remove)}>
              Remove from organization
            </RowMenuItem>
            <RowMenuItem icon={Trash2} destructive onSelect={intent(MemberIntentKind.Delete)}>
              Delete account…
            </RowMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface RoleItemProps {
  entry: MemberEntry;
  disabled: boolean;
  onChange: (role: Role) => void;
}

/** Grant or revoke by membership; never on yourself, nor on someone without a membership here. */
function RoleItem({ entry, disabled, onChange }: RoleItemProps) {
  if (entry.isSelf || entry.membership.none) return null;
  switch (entry.membership.val) {
    case Role.User:
      return (
        <RowMenuItem icon={ShieldCheck} disabled={disabled} onSelect={() => onChange(Role.Admin)}>
          Grant organization admin access
        </RowMenuItem>
      );
    case Role.Admin:
      return (
        <RowMenuItem icon={ShieldOff} disabled={disabled} onSelect={() => onChange(Role.User)}>
          Revoke organization admin access
        </RowMenuItem>
      );
    case Role.SuperAdmin:
      return null;
    default: {
      const _exhaustive: never = entry.membership.val;
      throw new Error(`Unhandled role: ${_exhaustive}`);
    }
  }
}

interface RowMenuItemProps {
  icon: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
  children: ReactNode;
}

function RowMenuItem({ icon: Icon, onSelect, disabled = false, destructive = false, children }: RowMenuItemProps) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "h-9 gap-2.5 rounded-input px-2.5 py-0 text-item focus:bg-well",
        destructive && "text-destructive focus:bg-destructive/10 focus:text-destructive"
      )}
    >
      <Icon aria-hidden className={cn("h-4 w-4 shrink-0", destructive ? "text-destructive" : "text-muted-foreground")} />
      {children}
    </DropdownMenuItem>
  );
}
