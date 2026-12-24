"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { CalendarClock, type LucideIcon } from "lucide-react";
import { toast, ToastActionsLayout } from "@/lib/toast";
import { type Option, None, Some } from "@/types/option";

interface RequestMessageInput {
  /** None when there's nothing to say, which also takes a shown message away. */
  message: Option<{
    /** Changes whenever there's something new to say. */
    key: string;
    text: string;
  }>;
  /** The button's label and what it does; it closes the message too. */
  action: { label: string; onClick: () => void };
  icon?: LucideIcon;
  /** Not now: it shows once this ends, unless it's been closed. */
  held?: boolean;
}

const closedKey = (key: string) => `move-request-message-closed:${key}`;

// Storage can be full or blocked, and then a closed message only returns sooner.
function isClosed(key: string): boolean {
  try {
    return sessionStorage.getItem(closedKey(key)) !== null;
  } catch {
    return false;
  }
}

function rememberClosed(key: string): void {
  try {
    sessionStorage.setItem(closedKey(key), "true");
  } catch {}
}

/** Says what's new about a request or a session until it's closed, once per browser tab. Returns what closes it. */
export function useRequestMessage({ message, action, icon = CalendarClock, held = false }: RequestMessageInput): () => void {
  const toastId = useRef<Option<string | number>>(None);
  const key = message.some ? message.val.key : "";
  const text = message.some ? message.val.text : "";

  const dismiss = () => {
    if (toastId.current.some) toast.dismiss(toastId.current.val);
    toastId.current = None;
  };
  const remember = () => {
    toastId.current = None;
    rememberClosed(key);
  };

  const show = useEffectEvent(() => {
    if (isClosed(key)) return;
    toastId.current = Some(
      toast(text, {
        ...(toastId.current.some && { id: toastId.current.val }),
        icon,
        duration: Infinity,
        actionsLayout: ToastActionsLayout.WrapBelow,
        action,
        onDismiss: remember,
      })
    );
  });

  useEffect(() => {
    if (!key || held) return;
    // Deferred, so React's repeated development effect doesn't show and dismiss it first.
    const timer = setTimeout(() => show());
    return () => {
      clearTimeout(timer);
      dismiss();
    };
  }, [key, held]);

  // A new time zone changes the words, not the message.
  useEffect(() => {
    if (toastId.current.some) show();
  }, [text]);

  return () => {
    dismiss();
    remember();
  };
}
