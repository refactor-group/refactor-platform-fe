"use client";

import { redirect } from "next/navigation";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import { useOrganizationList } from "@/lib/api/organizations";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { canScheduleInAny } from "@/types/coaching-relationship";

/** Opens the first settings page that applies to the viewer. */
export default function SettingsPage() {
  const { userId, lastKnown } = useAuthStore((state) => ({
    userId: state.userId,
    lastKnown: state.canScheduleSessions,
  }));
  const { currentOrganizationId } = useCurrentOrganization();
  const memberships = useOrganizationList(userId);
  const { relationships, isLoading, isError } = useCoachingRelationshipList(currentOrganizationId);

  // Right after login no organization is selected yet and the stored flag still says no,
  // so wait for the real answer. Someone in no organization never gets one selected.
  const selecting =
    !currentOrganizationId &&
    !memberships.isError &&
    (memberships.isLoading || memberships.organizations.length > 0);
  if (selecting || isLoading) return null;

  const canScheduleSessions = isError ? lastKnown : canScheduleInAny(relationships);
  redirect(canScheduleSessions ? "/settings/preferences" : "/settings/notifications");
}
