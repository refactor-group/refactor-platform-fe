import type { Id } from "@/types/general";

export enum MemberIntentKind {
  Pair = "pair",
  ChangeRelationship = "change-relationship",
  Remove = "remove",
  Delete = "delete",
}

/** What a row asks the page-level dialog host to open, and for whom. */
export interface MemberIntent {
  kind: MemberIntentKind;
  personId: Id;
}
