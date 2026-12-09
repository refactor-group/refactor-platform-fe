// Interacts with the action "review" receipt endpoint (ActionReviews contract).
// A per-(user, action) last-reviewed marker; the FE derives "reviewed since it
// last changed" from it.

import { siteConfig } from "@/site.config";
import { EntityApiError, Id, parseViewerMarker } from "@/types/general";
import { DateTime } from "ts-luxon";
import type { Option } from "@/types/option";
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
    const last = parseViewerMarker(data.last_reviewed_at);
    if (last.none) {
      throw new EntityApiError("POST", `${ACTIONS_BASEURL}/${actionId}/review`, new Error("Invalid last_reviewed_at"));
    }
    return {
      previousLastReviewedAt: parseViewerMarker(data.previous_last_reviewed_at),
      lastReviewedAt: last.val,
    };
  },
};
