// Interacts with the action "review" receipt endpoint (ActionReviews contract).
// A per-(user, action) last-reviewed marker; the FE derives "reviewed since it
// last changed" from it.

import { siteConfig } from "@/site.config";
import { EntityApiError, Id, parseViewerMarker } from "@/types/general";
import { DateTime } from "ts-luxon";
import { ResultAsync, err, ok } from "neverthrow";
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
  markReviewed: (actionId: Id, version: WireInstant): ResultAsync<MarkActionReviewed, EntityApiError> => {
    const url = `${ACTIONS_BASEURL}/${actionId}/review`;
    return ResultAsync.fromPromise(
      sessionGuard.post<ApiResponse<MarkActionReviewedWire>>(url, { updated_at: version }),
      (e) => EntityApiError.from("POST", url, e)
    ).andThen((res) => {
      const data = res.data.data;
      const last = parseViewerMarker(data.last_reviewed_at);
      if (last.none) {
        return err(new EntityApiError("POST", url, new Error("Invalid last_reviewed_at")));
      }
      return ok({
        previousLastReviewedAt: parseViewerMarker(data.previous_last_reviewed_at),
        lastReviewedAt: last.val,
      });
    });
  },
};
