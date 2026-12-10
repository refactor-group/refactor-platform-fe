import { useContext } from "react";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { TimezoneDisplayContext } from "@/lib/providers/timezone-display-provider";
import { getBrowserTimezone } from "@/lib/timezone-utils";

/** The zone times are shown in: the profile's, or the browser's while the device override is active. */
export function useUserTimezone(): string {
  const display = useContext(TimezoneDisplayContext);
  const profileZone = useProfileTimezone();
  return display.some ? display.val.displayZone : profileZone;
}

/** The profile's zone once signed in, else the browser's. Never follows the override. */
export function useProfileTimezone(): string {
  const { userSession } = useAuthStore((state) => ({ userSession: state.userSession }));
  // The signed-out default user (no id) carries "UTC", which isn't anyone's choice.
  return (userSession?.id && userSession.timezone) || getBrowserTimezone();
}
