"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Command as CommandPrimitive } from "cmdk";
import { ChevronDown } from "lucide-react";

import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { CommandItem, CommandList } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { MenuPerson } from "@/components/ui/open-session/types";
import {
  SearchPeopleStrip,
  keepEnterOnButton,
  resultCountLabel,
} from "@/components/ui/search/search-people-strip";
import {
  DIMMABLE_CLASSES,
  DIMMABLE_ROW_CLASSES,
  DIMMED_CLASSES,
  DIMMED_ROW_CLASSES,
  GROUP_HEADING_CLASSES,
  SearchResultGroup,
} from "@/components/ui/search/search-result-group";
import { SearchResultRow } from "@/components/ui/search/search-result-row";
import {
  SearchField,
  SearchButtonSize,
  SearchFieldPlace,
  type SearchFieldHandle,
} from "@/components/ui/search/search-field";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import { useSearch, type SearchFilters, type SearchState } from "@/lib/api/search";
import { otherParticipant } from "@/lib/people";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { useCoachingRelationshipStateStore } from "@/lib/providers/coaching-relationship-state-store-provider";
import { useOrganizationStateStore } from "@/lib/providers/organization-state-store-provider";
import {
  COLLAPSED,
  collapseTo,
  openField,
  type SearchFieldState,
} from "@/lib/search-field-state";
import { prefersReducedMotion } from "@/lib/utils/motion";
import { searchHitHref } from "@/lib/utils/search-hit-href";
import {
  type CoachingRelationshipWithUserNames,
  getRelationshipsForUser,
} from "@/types/coaching-relationship";
import type { Id } from "@/types/general";
import { type Option, Some, None } from "@/types/option";
import {
  DIRECTORY_TYPES,
  SearchHitType,
  isContentHit,
  isDirectoryHit,
  isSearchableQuery,
  type ContentHit,
  type SearchError,
  type SearchHit,
} from "@/types/search";
import { canSearchPeople } from "@/types/user";

function errorMessage(error: SearchError): string {
  switch (error.kind) {
    case "validation":
      return error.message;
    case "rate_limited":
      return "Too many searches at once. Pause a moment and try again.";
    case "unavailable":
      return "Search is temporarily unavailable.";
    case "network":
      return "Can't reach the server. Check your connection.";
    case "unknown":
      return "Something went wrong while searching.";
    default: {
      const _exhaustive: never = error;
      throw new Error(`Unhandled search error: ${_exhaustive}`);
    }
  }
}

const isTypingTarget = (target: EventTarget | null): boolean =>
  (target instanceof HTMLElement && target.isContentEditable) ||
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement;

/** Hits of one kind, in the server's order. */
export interface SearchHitGroup {
  type: SearchHitType;
  heading: string;
  hits: SearchHit[];
}

const GROUP_ORDER: ReadonlyArray<{ type: SearchHitType; heading: string }> = [
  { type: SearchHitType.User, heading: "People" },
  { type: SearchHitType.Organization, heading: "Organizations" },
  { type: SearchHitType.CoachingSession, heading: "Sessions" },
  { type: SearchHitType.Goal, heading: "Goals" },
  { type: SearchHitType.Action, heading: "Actions" },
  { type: SearchHitType.Agreement, heading: "Agreements" },
  { type: SearchHitType.Topic, heading: "Topics" },
  { type: SearchHitType.TranscriptSuggestion, heading: "Suggestions" },
  { type: SearchHitType.Transcript, heading: "Transcripts" },
];

/** Segments of one session's transcript all open the same place, so only the first is kept. */
export function firstTranscriptHitPerSession(hits: ContentHit[]): ContentHit[] {
  const seen = new Set<Id>();
  return hits.filter((hit) => {
    if (hit.type !== SearchHitType.Transcript) return true;
    if (seen.has(hit.coaching_session_id)) return false;
    seen.add(hit.coaching_session_id);
    return true;
  });
}

/** Groups hits by kind, People first; empty kinds are omitted. */
export function groupSearchHits(hits: SearchHit[]): SearchHitGroup[] {
  return GROUP_ORDER.map(({ type, heading }) => ({
    type,
    heading,
    hits: hits.filter((hit) => hit.type === type),
  })).filter((group) => group.hits.length > 0);
}

/** One person's hits, in the server's order. */
export interface PersonHitGroup {
  person: MenuPerson;
  hits: ContentHit[];
}

export interface HitsByPerson {
  /** In order of each person's first hit, so the best hit's person leads. */
  people: PersonHitGroup[];
  /** Hits with no relationship, or one that isn't in the loaded list. */
  other: ContentHit[];
}

/**
 * Groups hits by the other participant of each hit's relationship. Keyed by
 * person, not relationship: two people who coach each other are one group.
 */
export function groupSearchHitsByPerson(
  hits: ContentHit[],
  relationships: CoachingRelationshipWithUserNames[],
  userId: Id
): HitsByPerson {
  // An admin's list holds relationships they aren't part of; those have no "other" person.
  const relationshipsById = new Map(
    getRelationshipsForUser(userId, relationships).map((rel) => [rel.id, rel])
  );
  const groupsByPerson = new Map<Id, PersonHitGroup>();
  const other: ContentHit[] = [];
  for (const hit of hits) {
    if (!hit.coaching_relationship_id.some) {
      other.push(hit);
      continue;
    }
    const relationship = relationshipsById.get(hit.coaching_relationship_id.val);
    if (!relationship) {
      other.push(hit);
      continue;
    }
    const person = otherParticipant(relationship, userId);
    const group = groupsByPerson.get(person.userId);
    if (group) group.hits.push(hit);
    else groupsByPerson.set(person.userId, { person, hits: [hit] });
  }
  return { people: [...groupsByPerson.values()], other };
}

/** What the field searches. Only admins can switch: the backend returns people to nobody else. */
export enum SearchScope {
  Content = "content",
  People = "people",
}

const SCOPES: ReadonlyArray<{ scope: SearchScope; label: string }> = [
  { scope: SearchScope.Content, label: "Content" },
  { scope: SearchScope.People, label: "People" },
];

const DIRECTORY_FILTERS: SearchFilters = { types: [...DIRECTORY_TYPES] };

/** Rows shown per person before the band's count becomes an expander. */
export const PERSON_GROUP_ROW_CAP = 5;

interface GlobalSearchProps {
  className?: string;
}

/**
 * Header search: a magnifier that expands into a debounced keyword search
 * across sessions, goals, actions, agreements, topics, pending transcript
 * suggestions and transcripts, with grouped results beneath. Admins can
 * switch it to search people and organizations instead. Cmd/Ctrl+K or "/" opens it from outside a text input.
 */
export function GlobalSearch({ className = "" }: GlobalSearchProps) {
  const router = useRouter();
  const setCurrentCoachingRelationshipId = useCoachingRelationshipStateStore(
    (state) => state.setCurrentCoachingRelationshipId
  );
  const [query, setQuery] = useState("");
  const [field, setField] = useState<SearchFieldState>(COLLAPSED);
  const [resultsOpen, setResultsOpen] = useState(true);
  const fieldRef = useRef<SearchFieldHandle>(null);
  const expanded = field.kind === "expanded";
  const [pickedScope, setPickedScope] = useState(SearchScope.Content);
  // Each opening starts on content with results open, one that interrupts the collapse included.
  if (!expanded && pickedScope !== SearchScope.Content) setPickedScope(SearchScope.Content);
  if (!expanded && !resultsOpen) setResultsOpen(true);
  const roles = useAuthStore((store) => store.userSession?.roles);
  const canPickScope = canSearchPeople(roles ?? []);
  const scope = canPickScope ? pickedScope : SearchScope.Content;
  const { state, loadMore } = useSearch(
    query,
    scope === SearchScope.People ? DIRECTORY_FILTERS : undefined
  );
  const userId = useAuthStore((store) => store.userId);
  const currentOrganizationId = useOrganizationStateStore(
    (store) => store.currentOrganizationId
  );
  // Loaded once the field opens, and held through the collapse so groups don't reshuffle.
  const { relationships } = useCoachingRelationshipList(
    field.kind === "collapsed" ? null : currentOrganizationId
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isShortcut =
        (event.key === "k" && (event.metaKey || event.ctrlKey)) || event.key === "/";
      if (!isShortcut || isTypingTarget(event.target)) return;
      event.preventDefault();
      setField((current) => (current.kind === "expanded" ? current : openField()));
      fieldRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSelect = useCallback(
    (hit: SearchHit) => {
      const href = searchHitHref(
        hit,
        currentOrganizationId ? Some(currentOrganizationId) : None
      );
      if (href.none) return;
      // The dashboard fallback for a goal only shows it under its own relationship.
      if (hit.type === SearchHitType.Goal && hit.coaching_relationship_id.some) {
        setCurrentCoachingRelationshipId(hit.coaching_relationship_id.val);
      }
      setQuery("");
      setField(collapseTo(false));
      router.push(href.val);
    },
    [router, setCurrentCoachingRelationshipId, currentOrganizationId]
  );

  const searchable = isSearchableQuery(query);
  // An admin picks the scope before typing, so their dropdown opens with the field.
  const showDropdown = expanded && resultsOpen && (searchable || canPickScope);

  return (
    <SearchField
      ref={fieldRef}
      query={query}
      onQueryChange={(value) => {
        setQuery(value);
        setResultsOpen(true);
      }}
      state={field}
      onStateChange={setField}
      buttonLabel="Open search"
      tooltip={
        <>
          Search
          <span className="text-tiny text-muted-foreground">⌘K</span>
        </>
      }
      placeholder={scope === SearchScope.People ? "Search people" : "Search"}
      place={SearchFieldPlace.Header}
      renderRoot={({ className: rootClassName, onKeyDown, children }) => (
        <CommandPrimitive
          shouldFilter={false}
          loop
          label="Search"
          className={rootClassName}
          onKeyDown={onKeyDown}
        >
          {children}

          {showDropdown && (
            <div
              className="absolute left-4 right-4 top-full z-50 mt-2 rounded-popover border bg-popover p-1.5 text-popover-foreground shadow-popover md:left-auto md:right-0 md:w-[420px] md:max-w-[calc(100vw-32px)]"
              // Keep focus in the input: otherwise mousedown blurs it and the
              // dropdown unmounts before the click reaches the item.
              onMouseDown={(event) => event.preventDefault()}
            >
              {canPickScope && (
                <div
                  role="group"
                  aria-label="Search in"
                  className={cn(
                    "flex items-center gap-1.5 p-1",
                    searchable && "border-b border-hairline pb-2"
                  )}
                  onKeyDown={keepEnterOnButton}
                >
                  {SCOPES.map((option) => (
                    <Chip
                      key={option.scope}
                      selected={scope === option.scope}
                      onClick={() => setPickedScope(option.scope)}
                    >
                      {option.label}
                    </Chip>
                  ))}
                </div>
              )}
              <SearchResults
                // A person spotlit in one scope must not dim the other's rows.
                key={scope}
                state={state}
                relationships={relationships}
                userId={userId}
                onSelect={handleSelect}
                onLoadMore={loadMore}
              />
            </div>
          )}
        </CommandPrimitive>
      )}
      renderInput={(input) => <CommandPrimitive.Input {...input} />}
      clearButtonKeyDown={Some(keepEnterOnButton)}
      onInputFocus={() => setResultsOpen(true)}
      onBlurOutside={(closeResults) => closeResults && setResultsOpen(false)}
      queryDot={false}
      buttonSize={SearchButtonSize.Default}
      className={className}
    />
  );
}

interface SearchResultsProps {
  state: SearchState;
  relationships: CoachingRelationshipWithUserNames[];
  userId: Id;
  onSelect: (hit: SearchHit) => void;
  onLoadMore: () => void;
}

function SearchResults({ state, relationships, userId, onSelect, onLoadMore }: SearchResultsProps) {
  switch (state.kind) {
    case "idle":
      return null;
    case "loading":
      return <SearchResultsSkeleton />;
    case "error":
      return (
        <p role="alert" className="px-3 py-4 text-sm text-destructive">
          {errorMessage(state.error)}
        </p>
      );
    case "loaded":
      // A page of only unrecognised hit types parses to no hits but can still have more pages.
      if (state.hits.length === 0 && state.nextCursor.none) {
        return (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            No results for “{state.query.trim()}”
          </p>
        );
      }
      return (
        // Keyed by query: a new search resets the spotlight and expanded groups; more pages don't.
        <LoadedResults
          key={state.query}
          state={state}
          relationships={relationships}
          userId={userId}
          onSelect={onSelect}
          onLoadMore={onLoadMore}
        />
      );
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled search state: ${_exhaustive}`);
    }
  }
}

interface LoadedResultsProps extends Omit<SearchResultsProps, "state"> {
  state: Extract<SearchState, { kind: "loaded" }>;
}

function LoadedResults({ state, relationships, userId, onSelect, onLoadMore }: LoadedResultsProps) {
  const [spotlight, setSpotlight] = useState<Option<Id>>(None);
  const [expanded, setExpanded] = useState<ReadonlySet<Id>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);

  const hits = useMemo(
    () => firstTranscriptHitPerSession(state.hits.filter(isContentHit)),
    [state.hits]
  );
  const directoryHits = useMemo(() => state.hits.filter(isDirectoryHit), [state.hits]);
  const { people, other } = useMemo(
    () => groupSearchHitsByPerson(hits, relationships, userId),
    [hits, relationships, userId]
  );
  // Bands whenever "who" needs saying: several people, or one person beside unattributed hits.
  const unattributed = other.length + directoryHits.length;
  const banded = people.length > 1 || (people.length === 1 && unattributed > 0);
  const soloPerson = people.length === 1 && unattributed === 0 ? Some(people[0].person) : None;

  const pickPerson = (personId: Id) => {
    if (spotlight.some && spotlight.val === personId) {
      setSpotlight(None);
      return;
    }
    setSpotlight(Some(personId));
    const list = listRef.current;
    if (!list) return;
    const band = Array.from(list.querySelectorAll<HTMLElement>("[data-person-group]")).find(
      (group) => group.dataset.personGroup === personId
    );
    if (!band) return;
    list.scrollTo({
      top: band.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };

  const toggleExpanded = (personId: Id) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(personId)) next.add(personId);
      return next;
    });

  const isDimmed = (personId: Option<Id>): boolean =>
    spotlight.some && !(personId.some && personId.val === spotlight.val);

  return (
    <>
      {people.length > 1 && (
        <SearchPeopleStrip
          people={people.map(({ person, hits }) => ({ person, count: hits.length }))}
          spotlight={spotlight}
          onPick={pickPerson}
        />
      )}
      {soloPerson.some && (
        <div className="mb-0.5 flex items-center gap-2 border-b border-hairline px-2.5 pb-2 pt-1.5 text-xs text-muted-foreground">
          <PersonAvatar
            userId={soloPerson.val.userId}
            initials={soloPerson.val.initials}
            size={20}
          />
          <span>
            All results are with{" "}
            <span className="font-medium text-foreground">{soloPerson.val.fullName}</span>
          </span>
        </div>
      )}
      <CommandList ref={listRef} className="max-h-[min(24rem,60vh)]">
        {groupSearchHits(directoryHits).map((group) => (
          <SearchResultGroup
            key={group.type}
            heading={group.heading}
            hits={group.hits}
            dimmed={isDimmed(None)}
            onSelect={onSelect}
          />
        ))}
        {banded ? (
          <>
            {people.map((group) => (
              <PersonResultGroup
                key={group.person.userId}
                group={group}
                expanded={expanded.has(group.person.userId)}
                dimmed={isDimmed(Some(group.person.userId))}
                onToggleExpanded={toggleExpanded}
                onSelect={onSelect}
              />
            ))}
            {other.length > 0 && (
              <SearchResultGroup
                heading="Other results"
                hits={other}
                dimmed={isDimmed(None)}
                onSelect={onSelect}
                className="pt-2"
              />
            )}
          </>
        ) : (
          groupSearchHits(hits).map((group) => (
            <CommandPrimitive.Group
              key={group.type}
              heading={group.heading}
              className={GROUP_HEADING_CLASSES}
            >
              {group.hits.map((hit) => (
                <SearchResultRow key={`${hit.type}:${hit.id}`} hit={hit} onSelect={onSelect} />
              ))}
            </CommandPrimitive.Group>
          ))
        )}
        {state.loadMoreError.some && (
          <p role="alert" className="px-3 py-2 text-center text-xs text-destructive">
            {errorMessage(state.loadMoreError.val)}
          </p>
        )}
        {state.nextCursor.some && (
          <CommandItem
            value="__load_more__"
            onSelect={onLoadMore}
            disabled={state.isLoadingMore}
            className="m-1 justify-center text-xs text-muted-foreground"
          >
            {state.isLoadingMore ? (
              <>
                <Spinner className="mr-2 h-3.5 w-3.5" />
                Loading more…
              </>
            ) : state.loadMoreError.some ? (
              "Try again"
            ) : (
              "Show more results"
            )}
          </CommandItem>
        )}
      </CommandList>
    </>
  );
}

interface PersonResultGroupProps {
  group: PersonHitGroup;
  expanded: boolean;
  dimmed: boolean;
  onToggleExpanded: (personId: Id) => void;
  onSelect: (hit: SearchHit) => void;
}

// A plain group, not cmdk's: its heading is hidden from assistive tech and can't hold a button.
function PersonResultGroup({
  group: { person, hits },
  expanded,
  dimmed,
  onToggleExpanded,
  onSelect,
}: PersonResultGroupProps) {
  const label = resultCountLabel(hits.length);
  const visibleHits = expanded ? hits : hits.slice(0, PERSON_GROUP_ROW_CAP);
  return (
    <div
      role="group"
      aria-label={person.fullName}
      data-person-group={person.userId}
      data-dimmed={dimmed}
      className={cn(DIMMABLE_ROW_CLASSES, "pt-2 first:pt-1.5", dimmed && DIMMED_ROW_CLASSES)}
    >
      <div
        className={cn(
          "mb-0.5 flex h-10 items-center gap-2.5 rounded-input bg-well pl-[7px] pr-1.5",
          DIMMABLE_CLASSES,
          // Full strength while the expander holds keyboard focus.
          dimmed && [DIMMED_CLASSES, "focus-within:opacity-100"]
        )}
      >
        <PersonAvatar userId={person.userId} initials={person.initials} size={26} />
        <span className="min-w-0 flex-1 truncate text-item font-semibold text-foreground">
          {person.fullName}
        </span>
        {hits.length > PERSON_GROUP_ROW_CAP ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => onToggleExpanded(person.userId)}
            onKeyDown={keepEnterOnButton}
            className="inline-flex h-7 flex-none items-center gap-1 rounded-full pl-2.5 pr-1.5 text-pill font-medium text-ink-2 tabular-nums transition-colors duration-150 hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
            <ChevronDown
              className={cn(
                "h-[13px] w-[13px] transition-transform duration-200 motion-reduce:transition-none",
                expanded && "rotate-180"
              )}
              aria-hidden
            />
          </button>
        ) : (
          <span className="flex-none pr-1.5 text-pill font-medium text-muted-foreground tabular-nums">
            {label}
          </span>
        )}
      </div>
      {visibleHits.map((hit) => (
        <SearchResultRow key={`${hit.type}:${hit.id}`} hit={hit} onSelect={onSelect} />
      ))}
    </div>
  );
}

const SKELETON_ROW_COUNT = 3;

/** Placeholder rows shaped like results so the dropdown height holds steady when hits land. */
function SearchResultsSkeleton() {
  return (
    <div role="status" aria-label="Searching" className="p-1">
      {Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
        <div key={index} className="flex items-start gap-3 px-2 py-2">
          <Skeleton className="mt-0.5 h-4 w-4 rounded-sm" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
