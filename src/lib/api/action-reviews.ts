// Interacts with the action "review" receipt endpoint (ActionReviews contract).
// A per-(user, action) last-reviewed marker; the FE derives "reviewed since it
// last changed" from it.

import { siteConfig } from "@/site.config";
import { Id } from "@/types/general";
import { DateTime } from "ts-luxon";
import { type Option, Some, None } from "@/types/option";
import type { WireInstant } from "@/types/wire-instant";
import { sessionGuard } from "@/lib/auth/session-guard";
import { ApiResponse } from "./entity-api";

const ACTIONS_BASEURL: string = `${siteConfig.env.backendServiceURL}/actions`;

/**
 * Result of marking an action reviewed.
 * - `previousLastReviewedAt`: the caller's marker as it was BEFORE this call
 *   (None on first review).
 * - `lastReviewedAt`: the freshly-advanced marker (now).
 */
export interface MarkActionReviewed {
  previousLastReviewedAt: Option<DateTime>;
  lastReviewedAt: DateTime;
}

interface MarkActionReviewedWire {
  previous_last_reviewed_at: string | null;
  last_reviewed_at: string;
}

const toDateTimeOption = (value: unknown): Option<DateTime> => {
  if (typeof value === "string") {
    const dt = DateTime.fromISO(value, { setZone: true });
    if (dt.isValid) return Some(dt);
  }
  return None;
};

export const ActionReviewApi = {
  /**
   * `POST /actions/{id}/review` with the `updated_at` the viewer was shown. The
   * backend sets the caller's marker to the earlier of that and the action's
   * current `updated_at`; returns the prior value atomically.
   */
  markReviewed: async (actionId: Id, version: WireInstant): Promise<MarkActionReviewed> => {
    const res = await sessionGuard.post<ApiResponse<MarkActionReviewedWire>>(
      `${ACTIONS_BASEURL}/${actionId}/review`,
      { updated_at: version }
    );
    const data = res.data.data;
    const last = toDateTimeOption(data.last_reviewed_at);
    return {
      previousLastReviewedAt: toDateTimeOption(data.previous_last_reviewed_at),
      lastReviewedAt: last.some ? last.val : DateTime.now(),
    };
  },
};
