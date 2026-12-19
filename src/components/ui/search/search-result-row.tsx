import { DateTime } from "ts-luxon";

import { CommandItem } from "@/components/ui/command";
import { SearchHitIcon } from "@/components/ui/search/search-hit-icon";
import { SearchSnippet } from "@/components/ui/search/search-snippet";
import { searchHitHref } from "@/lib/utils/search-hit-href";
import { formatTimestamp } from "@/lib/utils/transcript-format-timestamp";
import { actionStatusToString } from "@/types/general";
import { type Option, Some, None } from "@/types/option";
import { SearchHitType, type SearchHit } from "@/types/search";

const TYPE_LABELS: Record<SearchHitType, string> = {
  [SearchHitType.CoachingSession]: "Session",
  [SearchHitType.Goal]: "Goal",
  [SearchHitType.Action]: "Action",
  [SearchHitType.Agreement]: "Agreement",
  [SearchHitType.Topic]: "Topic",
  [SearchHitType.TranscriptSuggestion]: "Suggestion",
  [SearchHitType.Transcript]: "Transcript",
  [SearchHitType.User]: "Person",
  [SearchHitType.Organization]: "Organization",
};

// Session dates arrive as naive ISO strings; read them as UTC so the calendar day is stable.
const formatDate = (iso: string): string =>
  DateTime.fromISO(iso, { zone: "utc" }).toFormat("MMM d, yyyy");

/** The secondary line under a hit's title, or None when there is nothing worth showing. */
function hitMeta(hit: SearchHit): Option<string> {
  const parts: string[] = [];
  switch (hit.type) {
    case SearchHitType.CoachingSession:
      parts.push(formatDate(hit.date));
      break;
    case SearchHitType.Goal:
      parts.push(actionStatusToString(hit.status));
      break;
    case SearchHitType.Action:
      parts.push(actionStatusToString(hit.status));
      if (hit.session_title.some) parts.push(hit.session_title.val);
      break;
    case SearchHitType.Agreement:
      if (hit.session_title.some) parts.push(hit.session_title.val);
      if (hit.session_date.some) parts.push(formatDate(hit.session_date.val));
      break;
    case SearchHitType.Topic:
      parts.push(hit.status);
      break;
    case SearchHitType.TranscriptSuggestion:
      parts.push("Pending review", hit.session_title);
      break;
    case SearchHitType.Transcript:
      parts.push(formatDate(hit.session_date), `${formatTimestamp(hit.start_ms)} in`);
      break;
    case SearchHitType.User:
      // The title falls back to the email for a person with no name.
      if (hit.email !== hit.title) parts.push(hit.email);
      break;
    case SearchHitType.Organization:
      parts.push(hit.slug);
      break;
    default: {
      const _exhaustive: never = hit;
      throw new Error(`Unhandled search hit type: ${_exhaustive}`);
    }
  }
  return parts.length > 0 ? Some(parts.join(" · ")) : None;
}

interface SearchResultRowProps {
  hit: SearchHit;
  onSelect: (hit: SearchHit) => void;
}

/** One search hit: icon, title, snippet, secondary line and kind. */
export function SearchResultRow({ hit, onSelect }: SearchResultRowProps) {
  const href = searchHitHref(hit);
  const meta = hitMeta(hit);
  return (
    <CommandItem
      value={`${hit.type}:${hit.id}`}
      onSelect={() => onSelect(hit)}
      disabled={href.none}
      className="cursor-pointer items-start gap-3 px-2 py-2"
    >
      <SearchHitIcon type={hit.type} className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/60" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-foreground">{hit.title}</div>
        {hit.snippet.some && (
          <SearchSnippet
            snippet={hit.snippet.val}
            className="mt-0.5 line-clamp-2 text-xs text-muted-foreground"
          />
        )}
        {meta.some && (
          <div className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">
            {meta.val}
          </div>
        )}
      </div>
      <span className="ml-auto shrink-0 text-tiny text-faint">{TYPE_LABELS[hit.type]}</span>
    </CommandItem>
  );
}
