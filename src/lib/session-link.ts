import { toast } from "@/lib/toast";
import type { Id } from "@/types/general";

export async function copyCoachingSessionLink(sessionId: Id): Promise<void> {
  await navigator.clipboard.writeText(`${window.location.origin}/coaching-sessions/${sessionId}`);
}

export async function copyCoachingSessionLinkWithToast(sessionId: Id): Promise<void> {
  try {
    await copyCoachingSessionLink(sessionId);
    toast("Session link copied");
  } catch (error) {
    console.error("Failed to copy the session link:", error);
    toast.error("Couldn't copy the session link");
  }
}
