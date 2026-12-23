// Interacts with the coaching_relationships/{relationshipId}/busy_times endpoint

import { errAsync, okAsync, ResultAsync } from "neverthrow";
import { DateTime } from "ts-luxon";
import { EntityApi } from "@/lib/api/entity-api";
import { toSessionDate } from "@/lib/session-window";
import { siteConfig } from "@/site.config";
import { type BusyTimes, type DateWindow, parseBusyTimes } from "@/types/busy-times";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";

/** Whose busy times to read. */
export interface BusyTimesSubject {
  relationshipId: Id;
  /** A session that doesn't count as busy, such as the one being moved. */
  exceptSessionId: Option<Id>;
}

interface BusyTimesParams extends BusyTimesSubject {
  window: DateWindow;
}

function busyTimesUrl({ relationshipId, exceptSessionId, window }: BusyTimesParams): string {
  const query = new URLSearchParams({
    from: toSessionDate(window.from),
    to: toSessionDate(window.to),
    ...(exceptSessionId.some && { except_session_id: exceptSessionId.val }),
  });
  return `${siteConfig.env.backendServiceURL}/coaching_relationships/${relationshipId}/busy_times?${query}`;
}

export const BusyTimesApi = {
  get: (params: BusyTimesParams): ResultAsync<BusyTimes, EntityApiError> => {
    const url = busyTimesUrl(params);
    const failed = (e: unknown) => EntityApiError.from("GET", url, e);
    return ResultAsync.fromPromise(EntityApi.getFn<unknown>(url), failed).andThen((raw) => {
      const times = parseBusyTimes(raw);
      return times.some ? okAsync(times.val) : errAsync(failed(new Error("Unreadable busy times")));
    });
  },
};

export type BusyTimesState = { kind: "loading" } | { kind: "error" } | { kind: "loaded"; times: BusyTimes };

// Never shown: the hook reads `loaded`, not `entity`.
const UNUSED_DEFAULT: BusyTimes = { from: DateTime.fromMillis(0), to: DateTime.fromMillis(0), busy: [] };

/** When the relationship's scheduler is busy; no request is made without a window. */
export function useBusyTimes({
  window,
  ...subject
}: BusyTimesSubject & { window: Option<DateWindow> }): BusyTimesState {
  const { loaded, isError } = EntityApi.useEntity<BusyTimes>(
    window.some ? busyTimesUrl({ ...subject, window: window.val }) : null,
    // SWR wants a rejecting promise; unwrap the Result at this boundary.
    async () => {
      if (window.none) throw new Error("No busy times window");
      const result = await BusyTimesApi.get({ ...subject, window: window.val });
      if (result.isErr()) throw result.error;
      return result.value;
    },
    UNUSED_DEFAULT,
    // Sessions with other people send the viewer no events, so each look refetches behind the cached one.
    { revalidateIfStale: true }
  );
  if (loaded.some) return { kind: "loaded", times: loaded.val };
  return isError ? { kind: "error" } : { kind: "loading" };
}
