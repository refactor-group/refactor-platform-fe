import { Command as CommandPrimitive } from "cmdk";

import { cn } from "@/components/lib/utils";
import { SearchResultRow } from "@/components/ui/search/search-result-row";
import type { SearchHit } from "@/types/search";

export const GROUP_HEADING_CLASSES =
  "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground";

// A group dims piece by piece, not as a whole: opacity on the group would also fade the
// highlighted row, and a child can't undo a parent's opacity.
export const DIMMABLE_CLASSES = "transition-opacity duration-150 motion-reduce:transition-none";
export const DIMMED_CLASSES = "opacity-[0.32]";
export const DIMMABLE_ROW_CLASSES =
  "[&_[cmdk-item]]:transition-opacity [&_[cmdk-item]]:duration-150 motion-reduce:[&_[cmdk-item]]:transition-none";
export const DIMMED_ROW_CLASSES = "[&_[cmdk-item]:not([data-selected=true])]:opacity-[0.32]";
const DIMMABLE_HEADING_CLASSES =
  "[&_[cmdk-group-heading]]:transition-opacity [&_[cmdk-group-heading]]:duration-150 motion-reduce:[&_[cmdk-group-heading]]:transition-none";
const DIMMED_HEADING_CLASSES = "[&_[cmdk-group-heading]]:opacity-[0.32]";

interface SearchResultGroupProps {
  heading: string;
  hits: SearchHit[];
  dimmed: boolean;
  onSelect: (hit: SearchHit) => void;
  className?: string;
}

/** A headed group that belongs to no person band, so it dims whenever one is spotlit. */
export function SearchResultGroup({
  heading,
  hits,
  dimmed,
  onSelect,
  className,
}: SearchResultGroupProps) {
  return (
    <CommandPrimitive.Group
      heading={heading}
      data-dimmed={dimmed}
      className={cn(
        GROUP_HEADING_CLASSES,
        DIMMABLE_HEADING_CLASSES,
        DIMMABLE_ROW_CLASSES,
        className,
        dimmed && [DIMMED_HEADING_CLASSES, DIMMED_ROW_CLASSES]
      )}
    >
      {hits.map((hit) => (
        <SearchResultRow key={`${hit.type}:${hit.id}`} hit={hit} onSelect={onSelect} />
      ))}
    </CommandPrimitive.Group>
  );
}
