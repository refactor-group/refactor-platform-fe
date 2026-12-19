import { Id, parseViewerMarker } from "@/types/general";
import type { DateTime } from "ts-luxon";
import { None, Some, type Option } from "@/types/option";

/** When a member last logged in and was last active, anywhere on the platform. */
export interface MemberActivity {
  user_id: Id;
  last_login_at: Option<DateTime>;
  last_active_at: Option<DateTime>;
}

export function parseMemberActivity(raw: unknown): Option<MemberActivity> {
  if (typeof raw !== "object" || raw === null) return None;
  const { user_id, last_login_at, last_active_at } = raw as Record<string, unknown>;
  if (typeof user_id !== "string") return None;
  return Some({
    user_id,
    last_login_at: parseViewerMarker(last_login_at),
    last_active_at: parseViewerMarker(last_active_at),
  });
}
