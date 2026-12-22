import type { DateTime } from "ts-luxon";
import { Id, parseViewerMarker } from "@/types/general";
import { None, Some, type Option } from "@/types/option";

/** When the other participant in a relationship was last active. */
export interface RelationshipActivity {
  user_id: Id;
  last_active_at: Option<DateTime>;
}

export function parseRelationshipActivity(raw: unknown): Option<RelationshipActivity> {
  if (typeof raw !== "object" || raw === null) return None;
  const { user_id, last_active_at } = raw as Record<string, unknown>;
  if (typeof user_id !== "string") return None;
  return Some({ user_id, last_active_at: parseViewerMarker(last_active_at) });
}
