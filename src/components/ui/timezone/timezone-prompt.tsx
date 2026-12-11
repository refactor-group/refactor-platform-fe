"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Globe } from "lucide-react";

import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { shouldPrompt } from "@/lib/timezone-display";
import { zoneLabel } from "@/lib/timezone-names";
import { errorToastShowing, subscribeToErrorToasts, toast } from "@/lib/toast";
import { unwrapOr } from "@/types/option";

const TIMEZONE_PROMPT_ID = "timezone-prompt";
const SIGN_IN_PATHS = ["/forgot-password", "/reset-password", "/setup"];

const onSignInPage = (path: string) =>
  path === "/" || SIGN_IN_PATHS.some((page) => path === page || path.startsWith(`${page}/`));

function promptMessage(browserZone: string, profileZone: string, desktop: boolean): string {
  const where = `You seem to be on ${zoneLabel(browserZone)}`;
  return desktop ? `${where} · Showing ${zoneLabel(profileZone)}` : where;
}

interface PromptToastProps {
  browserZone: string;
  profileZone: string;
  onSwitch: () => void;
  onKeep: () => void;
}

function PromptToast({ browserZone, profileZone, onSwitch, onKeep }: PromptToastProps) {
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  const errorShowing = useSyncExternalStore(subscribeToErrorToasts, errorToastShowing, () => false);
  const message = promptMessage(browserZone, profileZone, desktop);

  useEffect(() => {
    // Waits behind an error; dismissing by id leaves the pair unanswered.
    if (errorShowing) {
      toast.dismiss(TIMEZONE_PROMPT_ID);
      return;
    }
    toast(message, {
      id: TIMEZONE_PROMPT_ID,
      icon: Globe,
      duration: Infinity,
      action: { label: "Switch", onClick: onSwitch },
      cancel: { label: "Keep", onClick: onKeep },
      onDismiss: onKeep,
    });
  }, [errorShowing, message, onSwitch, onKeep]);

  useEffect(() => () => toast.dismiss(TIMEZONE_PROMPT_ID), []);

  return null;
}

/** Asks once per profile and browser zone pair whether to show times in the browser's zone. */
export function TimezonePrompt() {
  const display = useTimezoneDisplay();
  const pathname = usePathname();
  const { profileZone, browserZone, answered, showBrowserZone, markAnswered } = display;

  if (!shouldPrompt(display, answered) || onSignInPage(pathname) || browserZone.none) return null;

  return (
    <PromptToast
      browserZone={browserZone.val}
      profileZone={profileZone}
      onSwitch={showBrowserZone}
      onKeep={markAnswered}
    />
  );
}
