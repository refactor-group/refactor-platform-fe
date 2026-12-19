import { useContext, useMemo } from "react";
import { useProfileTimezone } from "@/lib/hooks/use-user-timezone";
import {
  type TimezoneDisplayContextValue,
  TimezoneDisplayContext,
} from "@/lib/providers/timezone-display-provider";
import { None } from "@/types/option";

const NO_ANSWERS: readonly string[] = [];
const noop = () => {};

/** The display zone, how it relates to the profile and browser zones, and the actions that switch it. */
export function useTimezoneDisplay(): TimezoneDisplayContextValue {
  const display = useContext(TimezoneDisplayContext);
  const profileZone = useProfileTimezone();
  const outsideProvider = useMemo(
    () => ({
      displayZone: profileZone,
      profileZone,
      browserZone: None,
      differ: false,
      overrideActive: false,
      answered: NO_ANSWERS,
      showBrowserZone: noop,
      showProfileZone: noop,
      markAnswered: noop,
    }),
    [profileZone]
  );
  return display.some ? display.val : outsideProvider;
}
