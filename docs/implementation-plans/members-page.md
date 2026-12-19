# Members page: living plan

The Members page body is rebuilt on the design system: one flat panel with columns, two views (By relationship, All people), member activity as columns, a role filter, a search field shared with the global search, a restyled row menu, real states, and paging by name for large organizations. The spec is the Claude Design handoff `design_handoff_members_page` (README plus screenshots 01 to 08). Where the README and a drawing differ, the README wins.

No backend change. Paging runs in the browser over the list the page already loads.

The build runs with the overseer-handoff workflow: one overseer owns this plan, writes each phase's handoff and reviews each phase; a fresh implementer subagent builds each phase in the `fe-members-page` worktree. Phases run back to back without a per-phase stop; Jim reviews the whole build in the browser at the end, after the overseer's own live test pass (Jim, 2026-12-19).

## Status

| PR | Scope | State |
| --- | --- | --- |
| 1 | `SearchField` lifted out of `GlobalSearch`, `SegmentedControl`, `FilterTrigger`; no visible change | Planned |
| 2 | The members list model and name-range paging, pure, with frozen tests; activity reshaped | Planned |
| 3 | The page: header, controls, both views, row menu, dialogs host, delete dialog, states, phones | Built |
| 4 | All people paged by name | Built |

## Decisions

| ID | Decision |
| --- | --- |
| D1 | Top rows are the roots of the coaching graph: people in at least one relationship who have no coach. Everyone else hangs beneath (Jim, 2026-12-19). |
| D2 | All four dialogs (Pair with…, Change relationship…, Remove, Delete account) live in one host at page level, opened by a `MemberIntent`. Rows only emit intents. A person can appear several times in By relationship, so per-row dialog state would duplicate. |
| D3 | The handlers in `member-card.tsx` (role change, resend, remove, delete) move into one hook, `useMemberActions`. Messages and refusal toasts stay as shipped, except the last-admin refusal (D15). |
| D4 | Columns are defined once per view (`MEMBER_COLUMNS`), as a CSS grid template shared by the column header and every row. |
| D5 | All people is an ARIA table on CSS grid. By relationship is nested lists (see Accessibility). |
| D6 | The view is remembered in `ui-preferences-store` (already persisted to localStorage), keyed by user id. |
| D7 | `AppearanceRow` keeps its menu radio semantics and adopts the segmented control's shared classes now, with no visible change (Jim, 2026-12-19). |
| D8 | The week grid's filter trigger is extracted as `FilterTrigger` (`forwardRef`, spreads props for `PopoverTrigger asChild`/`DropdownMenuTrigger asChild`, sizes 36px and 44px) and used by both filters. |
| D9 | This file is the committed living plan, added in PR 1 and kept current in every PR (Jim, 2026-12-19). |
| D10 | The signed-in person comes first in both views (Jim, 2026-12-19). By relationship: their group is the first top row; if they have a coach they also hang under that coach; with no relationship they lead the "No relationships yet" section. All people: their row is pinned above the name-ordered rows. |
| D11 | Paging leaves the pinned self row out of the name ranges: it sits above page 1's rows only, and the ranges and "51–100 of 240" count the rest plus one, so labels stay letters. |
| D12 | Colleagues between two coached people show under each person's nested row, path-guarded (Jim, 2026-12-19). |
| D13 | Folded rows below `md` (768), not `sm`. The phone title row (26px title, icon buttons, "+ Add", full-width switch) stays below `sm` (Jim, 2026-12-19). |
| D14 | The invited count always shows on the count line, filtered or not (Jim, 2026-12-19). |
| D15 | The last-admin refusal becomes `toast.error` with the shipped text; the inline line goes (Jim, 2026-12-19). |
| D16 | Colleague nodes are leaves; only Coaching nodes recurse. Each coached person still lists their colleagues once, so D12 holds without enumerating every path through a colleague team (Fable review). |
| D17 | PR 2 stacks on PR 1, so PR 3 gets every PR 1 piece and the plan file exists on every branch (Fable review; replaces "1 and 2 branch from main"). |
| D18 | Below `md`, closing the page search with text keeps the filter and shows a 6px `bg-brand` dot on the search button, like the role filter's dot (Fable review S7). |
| D19 | The view body waits for `ui-preferences-store` to hydrate (skeleton until then), so a stored All people never flashes By relationship. |
| D20 | Self as a top row with no coachees or colleagues reads "Coached by {first}" (or "+{n}") in the last column and shows no chevron. |
| D21 | Resend lives only in the ⋯ menu at every width; no link beside the pill (Jim, 2026-12-19, to reduce clutter). |
| D22 | Chevron at the far left of top rows; menu reads Pair with other member / Change relationship type; column header Org role (Jim, 2026-12-19). Below `md` children skip the chevron's slot and their line hangs from the chevron's center, so names keep their room. Below `sm` the invite pill and "You" lead the folded line, the ⋯ column is 32px (its 44px button overhangs the row padding), the column gap is 8px, and below 380px Add is a 44px "+" named Add member; the title never wraps. |

## 1. The model (`src/lib/members-list/`, pure, no React)

Types first, in `members-list/people.ts`:

```ts
export enum MembersView { ByRelationship = "by-relationship", AllPeople = "all-people" }
export enum RoleFilter { All = "all", Admins = "admins", Members = "members" }
export enum LinkKind { Coaching = "coaching", Colleague = "colleague" }

/** One member, normalized once from User. */
export interface MemberEntry {
  id: Id;
  user: User;           // handed to the dialogs unchanged
  fullName: string;
  firstName: string;
  email: string;
  membership: Option<Role>; // gates Grant/Revoke exactly as the card does; None reads "Member"
  invite: InviteStatus;     // null normalized to "active"
  relationships: CoachingRelationshipWithUserNames[]; // this person's, for the dialogs
  isSelf: boolean;
  coaches: Id[];        // by name
  coachees: Id[];       // by name
  colleagues: Id[];     // by name
}

export interface MemberNode {
  key: string;          // path of ids, unique per appearance
  personId: Id;
  link: LinkKind;
  note: Option<string>; // "Coached by Ehab", "Also coached by Mark +2"
  children: MemberNode[];
}

export interface MemberGroup { head: Id; summary: string; children: MemberNode[] }
export type PageSlot = { kind: "page"; index: number } | { kind: "gap" };
export interface Hierarchy { groups: MemberGroup[]; unpaired: Id[] }
```

Functions:

| Module | Function | Rule |
| --- | --- | --- |
| `people.ts` | `memberEntries(users, relationships, orgId, selfId): Map<Id, MemberEntry>` | One pass; coaches, coachees and colleagues sorted by full name. Edges to anyone not in `users` are dropped, so a person whose only coach is absent becomes a top row |
| `types/user.ts` | `compareByFullName(a, b)` | `Intl.Collator("en", { sensitivity: "base" })` on full name. `sortUsersAlphabetically` switches to it; the one comparator everywhere, and paging derives its letter buckets from the same normalized key |
| `hierarchy.ts` | `buildHierarchy(people, selfId): Hierarchy` | Top rows: people with a relationship and no coach (D1), by name, with self first (D10). A group's children: its coachees (Coaching) then its colleagues (Colleague), each by name. A Coaching child who is not a top row expands its own coachees and colleagues (D12), recursively; Colleague nodes are leaves (D16). A path guard stops anyone appearing twice on one branch. Anyone left unreached (a coaching cycle) becomes a top row, by name, until everyone in a relationship is placed. `unpaired`: no relationship, by name, self first |
| `hierarchy.ts` | `nodeNote(person, parentId, depth)` | Other coaches besides the parent: "Also coached by {first}" or "Also coached by {first} +{n}". Otherwise, at depth 2 or more: "Coached by {parent first}". Colleague nodes: None |
| `copy.ts` | `relationshipSummary(entry)` | "Coaches 3 people · 1 colleague", "Coaches 1 person", "2 colleagues"; neither: the coached-by line (D20) |
| `copy.ts` | `coachedByCell(coachNames)` | "No coach", "Jim Hodapp", "Jim Hodapp, Mark Richardson", past two "+{n}" |
| `copy.ts` | `phoneLine(...)` | The folded second line for each row kind (section 8) |
| `copy.ts` | `countLine(org, total, invited, matches: Option<number>)` | "{org} · {n} people · {k} invited"; filtered "{org} · {m} of {n} people · {k} invited" (D14). People, never rows |
| `copy.ts` | `noMatchCopy(query, role)` | Search: "No one matches “zed”." / "Check the spelling, or search by email." / Clear search. Filter: "No admins match." / "Try another role." / Clear filter. Both: "No admins match “zed”." / "Check the spelling, or try another role." / Clear search and filter |
| `filter.ts` | `matchesQuery(person, query)` | Case-insensitive, accent-folded substring on first, last, full and display name and email; trimmed; empty matches all |
| `filter.ts` | `matchesRole(person, role)` | Admins: membership `Admin`; Members: anything else |
| `filter.ts` | `filterHierarchy(h, match): FilteredHierarchy` | Keeps a node that matches or has a matching descendant; a kept node that does not match is `dimmed`. A group with no match is dropped. "No relationships yet · {n}" counts the filtered section |
| `filter.ts` | `filterPeople(people, match)` | All people: self pinned (D10), then by name |
| `filter.ts` | `roleCounts(people)` | Counts for the role menu, over the whole organization |

`src/lib/name-range-pages.ts` (generic, kept apart so server paging can replace it):

```ts
export interface NamePage { start: number; end: number; label: string }
export function namePages<T>(items: readonly T[], keyOf: (t: T) => string, size = 50): NamePage[];
export function pageWindow(current: number, total: number): PageSlot[]; // 7 slots max
```

- Buckets: the first letter of the normalized key (accents folded, upper case). Anything outside A–Z is one "#" bucket, first.
- Whole-letter buckets pack greedily while the page stays at or under `size`. Labels read "A–C", or "D" alone.
- A letter larger than `size` takes its own pages, split at second-letter boundaries ("Sa–Sm", "Sn–Sz"); those pages never merge with other letters. If a single second-letter bucket is still larger than `size`, every label falls back to numbers.
- If `items` is not in key order, labels fall back to numbers.
- The caller gates: paging applies only when the organization has more than 100 people, and then only when the filtered result has more than 50. Otherwise one page, no footer.
- Self is pinned (D10, D11): it sits above page 1's rows when it matches, and is left out of `namePages`. Page 1 reads "1–51 of 240 people", page 2 "52–101", and so on. Self not matching: no pin, plain ranges.
- The page resets to the first when the search, filter or view changes, and clamps when the page count shrinks (a delete).

`member-activity-copy.ts` changes shape so the cells get bare times; the line component that used the prefixes is deleted with the card:

```ts
export type ActivitySummary =
  | { kind: "neverLoggedIn" }
  | { kind: "notSeen"; lastLogin: Option<string> }        // gains lastLogin
  | { kind: "activeNow"; lastLogin: Option<string> }
  | { kind: "lastActive"; when: string; lastLogin: Option<string> }; // "3 hours ago"
```

## 2. `SearchField` (`src/components/ui/search/search-field.tsx`)

The field state machine moves to `src/lib/search-field-state.ts` (pure): states `collapsed`, `collapsing`, `expanded`; transitions `open`, `reopen` (focus or click on the input while collapsing), `collapseTo`, `finishCollapse`, `afterBlur(state, hasQuery, inline)` returning the next state plus whether results should close, `afterEscape`. `SearchField` owns the button and its tooltip, the root's width animation, the overlay below `md`, the icon, the input (with `tabIndex=-1` while collapsing), the clear button (with its `onMouseDown` preventDefault), Escape, blur and focus return.

```ts
interface SearchFieldProps {
  query: string;
  onQueryChange: (query: string) => void;
  state: SearchFieldState;                     // controlled, from useSearchFieldState()
  onStateChange: (next: SearchFieldState) => void;
  buttonLabel: string;                         // aria-label: "Open search", "Find a person"
  tooltip: ReactNode;                          // "Search ⌘K" in the header, "Find a person" on the page
  placeholder: string;
  place: SearchFieldPlace;                     // Header: 340px, 36px overlay; Page: 280px, 44px/16px overlay
  renderRoot: (root: SearchRootProps) => ReactNode;   // gets className, onKeyDown and children; GlobalSearch renders CommandPrimitive plus its dropdown
  renderInput: (input: SearchInputProps) => ReactNode; // GlobalSearch renders cmdk's Input
  clearButtonKeyDown: Option<KeyboardEventHandler>;    // GlobalSearch passes keepEnterOnButton
  onInputFocus: () => void;
  onBlurOutside: (closeResults: boolean) => void;
}
// forwardRef handle: { focus(): void } so the ⌘K and / shortcuts can refocus a blurred, open pill.
```

`plainRoot` and `plainInput` are exported defaults for page searches. What stays in `GlobalSearch`: cmdk, `resultsOpen`, scopes, the ⌘K and / shortcuts, results, select and navigation.

Proof the global search did not change, in order:
1. A first commit adds characterization tests to `global-search.test.tsx` for what it doesn't yet assert: tooltip text with ⌘K, the overlay and width classes on the root, ⌘K refocusing a blurred pill with text, the dropdown inside the overlay element, re-expanding from collapsing, clear keeping focus. They pass on the old code.
2. From then on the file is frozen: zero lines changed by the extraction, all green.
3. `__tests__/e2e/header.spec.ts` runs unchanged and green.
4. Before and after screenshots of the header search at 1440 and 390 in four states (rest, open empty, typed with results, blurred with text), compared and attached to the PR.

## 3. `SegmentedControl` (`src/components/ui/segmented-control.tsx`)

Radix `RadioGroup` (installed): `role="radiogroup"`, arrow keys move the selection. Track `rounded-full bg-fill p-0.5`; item `text-[13px] font-medium text-muted-foreground`, checked `bg-background text-foreground shadow-sm`. Sizes `Sm` (32px, page) and `Lg` (44px, phones, full width), plus `Xs` (22px) classes only. `__tests__/components/ui/user-menu.test.tsx` stays green for the `AppearanceRow` change. `AppearanceRow` takes the `Xs` classes now and keeps `DropdownMenuRadioItem`: a radiogroup inside a menu breaks the menu's own arrow keys (D7).

## 4. Components (`src/components/ui/members/list/`)

| Component | Role |
| --- | --- |
| `MembersList` | Replaces `member-container.tsx`. Builds the model, holds view, query, role, page and collapsed groups, sets `isACoach`, renders header, panel and `MemberDialogs`. While a search or filter is active every group renders open and the chevrons hide; the stored collapsed set is untouched, so clearing restores it |
| `MembersListHeader` | Title, count line (live region), `FilterChip`, controls; phone layout |
| `RoleFilter` | `FilterTrigger` plus a system menu: "Role" label, All roles, Admins, Members with counts |
| `MembersListPanel` | Panel chrome, pinned column header, and the state body: skeleton, `CardError`, no match, or a view |
| `MemberColumns` | `MEMBER_COLUMNS[view]`: header labels and the grid template per breakpoint (D4) |
| `RelationshipView` | Groups, child rows, connectors, collapse; the "No relationships yet" section |
| `AllPeopleView` | Rows; `MembersPager` sits in the panel's footer, outside the table |
| `MemberRow` | One row, `RowSize.Top` or `RowSize.Child`; slots for the cells |
| `PersonCell`, `ActivityCell`, `RelationshipCell`, `CoachedByCell` | Cells, one file each. `ActivityCell` shows the skeleton bar, a faint dash, or the summary |
| `InvitePill`, `LinkPill` | Invited / Invitation expired / Expired, with no Resend link beside it (D21); Coaching / Colleague |
| `RowMenu` | The ⋯ system menu; emits `MemberIntent`s and role changes, and leads with Resend invitation on an expired invite, the only place Resend lives (D21). `pendingRole` moves from per-card to the shared hook, keyed by user id |
| `MemberDialogs` | Host for `AddRelationshipDialog`, `ChangeRelationshipDialog`, `RemoveMemberDialog`, `DeleteAccountDialog` (D2) |
| `RemoveMemberDialog` | The shipped remove `AlertDialog`, moved out of the card unchanged |
| `DeleteAccountDialog` | New (section 6) |
| `MembersPager` | Footer (PR 4) |

Hooks: `useMemberActions(orgId, onRefresh)` in `members/list/use-member-actions.ts` (D3); `useMembersView(userId)` over `ui-preferences-store` (D6).

Deleted: `member-container.tsx`, `member-list.tsx`, `member-card.tsx`, `member-activity-line.tsx`, and their tests (`member-card*.test.tsx`, `member-activity-line.test.tsx`, `member-container-activity.test.tsx`), after their cases move to `useMemberActions`, `RowMenu` and list tests. `getUserDisplayRoles`, `getUserCoaches` and `getUserColleagues` in `lib/utils/user-roles.ts` lose their only caller and go too, with their tests.

Also updated in PR 3: `__tests__/app/organizations/members/members-page.test.tsx` (stubs `MemberContainer`, asserts "Error loading members"); the e2e specs that drive this page (`add-relationship-dialog.spec.ts`, `time-zone.spec.ts`, `member-activity.spec.ts`, `member-role-change.spec.ts`, and the live `existing-member-tab-live.spec.ts`, `multi-org-live.spec.ts`); and the manual plans that describe the card (`colleague_relationships_`, `member_role_change_`, `relationship_access_manual_testing.md`). `__tests__/e2e-browser-tags.test.ts` must stay green for the new `@phone` tests.

`page.tsx` keeps the access check, the `addMember` param and the Forbidden and signed-out returns. Its loading and failure branches move into the panel so the header and controls always render.

## 5. Member activity as columns

`useMemberActivity(orgId)` drops `enabled` (its only caller is admin-only) and returns a union in place of `Option<Map>`: `{ kind: "loading" } | { kind: "loaded"; byUser } | { kind: "failed"; retry }`. Cells: loading, a short `Skeleton` bar; failed, a `text-faint` dash with `aria-label="Not available"`; loaded, the summary. One toast on failure, "Member activity did not load.", with Try again (`retry`), with a stable toast id (`member-activity-failed`) so SWR's focus revalidation doesn't stack toasts; built in PR 3. `useNow(60_000)` stays in `MembersList`.

## 6. Delete confirmation

`DeleteAccountDialog`, shaped like the Remove dialog. Title "Delete {Name}'s account". Body: "This deletes {Name}'s account in every organization and it can't be undone." (Jim, 2026-12-19) Buttons: Cancel; "Delete account" in `destructive`, "Deleting…" while pending. The coaching-history refusal keeps its toast with "Remove from organization", which now opens the Remove dialog through the host.

## 7. States

| State | Body |
| --- | --- |
| Loading | Header and controls as normal; five skeleton rows inside the panel, shaped like top rows |
| List failed | `CardError` "Members did not load." with Try again (refreshes users and relationships) |
| Activity failed | Section 5 |
| No match | `noMatchCopy`: title, hint, secondary button that clears |
| Failed action | Shipped toasts |

## 8. Responsive

| Width | Layout |
| --- | --- |
| `lg` (1024) and up | All columns |
| `md` to `lg` | Last login dropped; last column truncates |
| Below `md` | Folded rows (D13): second line per row, ⋯ always shown with a 44px hit area, "Expired", indent 28px, Last login dropped; the chevron stays first in a top row, children skip its slot and hang from its center (D22); the second line wraps to at most two lines |
| Below `sm` | Also the phone title row: "Members" 26px on one line, 44px search and filter icons, "+ Add" (a 44px "+" named Add member below 380px), count under the title, view switch full width at 44px. Rows: the invite pill and "You" leave the name line and lead the second line; ⋯ column 32px with the 44px button overhanging the row padding; column gap 8px (D22) |

Below `md` the open search lays over the title row (`relative` on that row), 44px tall, 16px text, and blur closes it; text stays and the button shows a dot (D18).

The column header is `sticky top-14` (the 56px app header). No ancestor of the panel may set `overflow`; the panel's rounded border is drawn on the panel, not clipped. The e2e spec scrolls and asserts the header stays at 56px.

## 9. Accessibility

- All people: `role="table"` with `rowgroup`, `row`, `columnheader`, `cell` on the CSS grid. A real `<table>` fights the pinned header, the hover radius and the phone fold. Folded cells keep `role="cell"`.
- By relationship: nested lists. `<ul aria-label="Members by relationship">`; each group an `<li>` holding the top row and `<ul aria-label="People {name} works with">`. The column header row is `aria-hidden`; cells carry `sr-only` labels ("Org role", "Last active"). A treegrid would need a full roving-focus model for little gain on a page of buttons.
- Focus order follows reading order: collapse, Pair with someone, ⋯. Hover-revealed controls show on `focus-visible` and on `[@media(hover:none)]`.
- Collapse button: "Collapse {name}'s people" / "Expand {name}'s people", `aria-expanded`, `aria-controls`. ⋯ keeps "Actions for {name}".
- Count line: `aria-live="polite"`. Dimmed rows stay in the tree, never `aria-hidden`.

## 10. Tests

| Level | What |
| --- | --- |
| Pure | `__tests__/lib/members-list/*.test.ts`, `__tests__/lib/name-range-pages.test.ts`, `__tests__/lib/search-field-state.test.ts`. The overseer writes the model assertions in the PR 2 handoff and freezes them; they include a colleague team of 8 (size stays linear), a coaching cycle, a coach absent from `users`, self coached with nothing else, 60 "Sam…" names, accented and non-Latin names, and the paging gate at 100 and 50 |
| Component | `SearchField`, `SegmentedControl`, `RoleFilter`, `MemberRow`, `RowMenu`, `MemberDialogs`, `DeleteAccountDialog`, `MembersPager`, `useMemberActions`, `MembersList` states |
| Frozen | `global-search.test.tsx` after its characterization commit; `header.spec.ts` unchanged |
| E2E (mocked) | `members-page.spec.ts`: both views, search, filter, combined, menu and delete dialog, activity failure, paging, `@phone` fold. `member-activity.spec.ts` and `member-role-change.spec.ts` updated |
| Manual | `docs/test-plans/members_page_manual_testing.md`, one part per PR, at 360, 390, 768, 1024 and 1440 |

`docs/design-system.md` gains Search fields, Segmented control, the Members page pattern and Paging by name ranges (written from the shipped code, in the doc's existing voice), and drops the Members page from "Specified, not yet implemented".

## 11. PRs

1. **Controls, no visible change.** `SearchField` and its state module, `GlobalSearch` on it; `SegmentedControl`, `AppearanceRow` on its classes; `FilterTrigger`, `WeekFilter` on it.
2. **Model** (stacks on PR 1, D17). `members-list/`, `name-range-pages.ts`, `ActivitySummary` reshape (the shipped line adapts until PR 3), `useMemberActivity` union. Frozen tests.
3. **The page.** Phases: 3a `useMemberActions`, `MemberDialogs`, `DeleteAccountDialog`, built and tested standalone (the card is left alone until 3e deletes it); 3b header, controls, panel, states, All people, row menu, invite pills; 3c By relationship, link pills, and `page.tsx` switches to the new list; 3d phones (folded rows below `md`, phone title row below `sm`, search overlay and dot); 3e deletions, e2e, test plan, design system.
4. **Paging.** `MembersPager` over `namePages`.

PR 1 branches from main; 2, 3 and 4 stack in order (D17). Stacked PRs get no CI, so the workflow is dispatched by hand on them.
