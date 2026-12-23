"use client";

import { redirect } from "next/navigation";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { canScheduleInAny } from "@/types/coaching-relationship";

/** Opens the first settings page that applies to the viewer. */
export default function SettingsPage() {
  const { currentOrganizationId } = useCurrentOrganization();
  const { relationships, isLoading, isError } = useCoachingRelationshipList(currentOrganizationId);
  const lastKnown = useAuthStore((state) => state.canScheduleSessions);

  // Right after login the stored flag still says no, so wait for the real answer.
  if (!currentOrganizationId || isLoading) return null;

  const canScheduleSessions = isError ? lastKnown : canScheduleInAny(relationships);
  redirect(canScheduleSessions ? "/settings/preferences" : "/settings/notifications");
}
