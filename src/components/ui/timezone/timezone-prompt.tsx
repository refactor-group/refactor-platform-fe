"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Globe } from "lucide-react";

import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { promptZone } from "@/lib/timezone-display";
import { zoneLabel } from "@/lib/timezone-names";
import { errorToastShowing, subscribeToErrorToasts, toast, ToastActionsLayout } from "@/lib/toast";

const TIMEZONE_PROMPT_ID = "timezone-prompt";
const SIGN_IN_PATHS = ["/forgot-password", "/reset-password", "/setup"];

const onSignInPage = (path: string) =>
  path === "/" || SIGN_IN_PATHS.some((page) => path === page || path.startsWith(`${page}/`));

interface PromptToastProps {
  browserZone: string;
  profileZone: string;
  onSwitch: () => void;
  onKeep: () => void;
}

function PromptToast({ browserZone, profileZone, onSwitch, onKeep }: PromptToastProps) {
  const errorShowing = useSyncExternalStore(subscribeToErrorToasts, errorToastShowing, () => false);
  const browser = zoneLabel(browserZone);
  const profile = zoneLabel(profileZone);

  useEffect(() => {
    // Waits behind an error; dismissing by id leaves the pair unanswered.
    if (errorShowing) {
      toast.dismiss(TIMEZONE_PROMPT_ID);
      return;
    }
    toast(`You seem to be on ${browser}`, {
      id: TIMEZONE_PROMPT_ID,
      icon: Globe,
      actionsLayout: ToastActionsLayout.WrapBelow,
      duration: Infinity,
      action: { label: `Use ${browser}`, onClick: onSwitch },
      cancel: { label: `Keep ${profile}`, onClick: onKeep },
      onDismiss: onKeep,
    });
  }, [errorShowing, browser, profile, onSwitch, onKeep]);

  useEffect(() => () => toast.dismiss(TIMEZONE_PROMPT_ID), []);

  return null;
}

/** Asks once per profile and browser zone pair whether to show times in the browser's zone. */
export function TimezonePrompt() {
  const display = useTimezoneDisplay();
  const pathname = usePathname();
  const zone = promptZone(display, display.answered);

  if (zone.none || onSignInPage(pathname)) return null;

  return (
    <PromptToast
      browserZone={zone.val}
      profileZone={display.profileZone}
      onSwitch={display.showBrowserZone}
      onKeep={display.markAnswered}
    />
  );
}
