"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { CalendarClock } from "lucide-react";
import { type HeaderRequest, headerRequestKey, headerRequestText } from "@/lib/move-request";
import { toast, ToastActionsLayout } from "@/lib/toast";
import { type Option, None, Some } from "@/types/option";

interface RequestMessageInput {
  /** None when there's nothing to say, which also takes a shown message away. */
  request: Option<HeaderRequest>;
  zone: string;
  /** The button's label and what it does; it closes the message too. */
  action: { label: string; onClick: () => void };
}

/** The answer's message goes on a line of its own; its own line breaks would make the toast too tall. */
function messageText(current: HeaderRequest, zone: string): string {
  const { answer_note: note } = current.request;
  const text = headerRequestText(current, zone);
  return note.some ? `${text}\n"${note.val.replace(/\s+/g, " ")}"` : text;
}

const closedKey = (request: string) => `move-request-message-closed:${request}`;

/** Says what the header's mark is about until it's closed, once per browser tab. Returns what closes it. */
export function useRequestMessage({ request, zone, action }: RequestMessageInput): () => void {
  const toastId = useRef<Option<string | number>>(None);
  const key = request.some ? headerRequestKey(request.val) : "";

  const dismiss = () => {
    if (toastId.current.some) toast.dismiss(toastId.current.val);
    toastId.current = None;
  };
  const remember = () => sessionStorage.setItem(closedKey(key), "true");

  const show = useEffectEvent(() => {
    if (request.none || sessionStorage.getItem(closedKey(key))) return;
    toastId.current = Some(
      toast(messageText(request.val, zone), {
        icon: CalendarClock,
        duration: Infinity,
        actionsLayout: ToastActionsLayout.WrapBelow,
        action,
        onDismiss: remember,
      })
    );
  });

  useEffect(() => {
    if (!key) return;
    // Deferred, so React's repeated development effect doesn't show and dismiss it first.
    const timer = setTimeout(() => show());
    return () => {
      clearTimeout(timer);
      dismiss();
    };
  }, [key]);

  return () => {
    remember();
    dismiss();
  };
}
