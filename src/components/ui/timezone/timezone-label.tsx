"use client";

import { Globe } from "lucide-react";

export function TimezoneLabel({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-normal text-muted-foreground">
      <Globe aria-hidden className="h-3 w-3 shrink-0" />
      {text}
    </span>
  );
}

/** The label joined to the end of the line it sits on by a middle dot. */
export function JoinedTimezoneLabel({ text }: { text: string }) {
  // A space, not a margin, so a wrapped label starts flush.
  return (
    <>
      {" "}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span aria-hidden className="text-faint">
          ·
        </span>
        <TimezoneLabel text={text} />
      </span>
    </>
  );
}
