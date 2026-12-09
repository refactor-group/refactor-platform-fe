import { ExternalLink } from "lucide-react";

export const NEW_TAB_LINK_PROPS = { target: "_blank", rel: "noopener noreferrer" } as const;

export function NewTabMark() {
  return (
    <>
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </>
  );
}
