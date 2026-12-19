import { cn } from "@/components/lib/utils";
import { Pill } from "@/components/ui/pill";
import { invitePillLabel } from "@/lib/members-list/copy";
import type { InviteStatus } from "@/types/user";

function pillColors(invite: InviteStatus): string {
  switch (invite) {
    case "pending":
    case "active":
      return "bg-fill text-ink-2";
    case "expired":
      return "bg-on-hold-fill text-on-hold-text";
    default: {
      const _exhaustive: never = invite;
      throw new Error(`Unhandled invite status: ${_exhaustive}`);
    }
  }
}

interface InvitePillProps {
  invite: InviteStatus;
  className: string;
}

/** "Invited" or "Invitation expired" ("Expired" below md); nothing once accepted. */
export function InvitePill({ invite, className }: InvitePillProps) {
  const wide = invitePillLabel(invite, false);
  const phone = invitePillLabel(invite, true);
  if (wide.none || phone.none) return null;
  return (
    <Pill className={cn("shrink-0", pillColors(invite), className)}>
      {wide.val === phone.val ? (
        wide.val
      ) : (
        <>
          <span className="md:hidden">{phone.val}</span>
          <span className="hidden md:inline">{wide.val}</span>
        </>
      )}
    </Pill>
  );
}
