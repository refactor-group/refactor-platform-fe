// Interacts with the users/{userId}/busy_times endpoint

import { useMemo } from "react";
import { errAsync, okAsync, ResultAsync } from "neverthrow";
import { DateTime } from "ts-luxon";
import { EntityApi } from "@/lib/api/entity-api";
import { USERS_BASEURL } from "@/lib/api/users";
import { toSessionDate } from "@/lib/session-window";
import { type BusyTimes, type DateWindow, parseBusyTimes } from "@/types/busy-times";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";

export interface BusyTimesSubject {
  /** The person whose time it is. */
  userId: Id;
  /** A session that doesn't count as busy, such as the one being moved. */
  exceptSessionId: Option<Id>;
}

interface BusyTimesParams extends BusyTimesSubject {
  window: DateWindow;
}

function busyTimesUrl({ userId, exceptSessionId, window }: BusyTimesParams): string {
  const query = new URLSearchParams({
    from: toSessionDate(window.from),
    to: toSessionDate(window.to),
    ...(exceptSessionId.some && { except_session_id: exceptSessionId.val }),
  });
  return `${USERS_BASEURL}/${userId}/busy_times?${query}`;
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

/** When a person is busy; None makes no request. */
export function useBusyTimes(params: Option<BusyTimesParams>): BusyTimesState {
  const { loaded, isError } = EntityApi.useEntity<BusyTimes>(
    params.some ? busyTimesUrl(params.val) : null,
    // SWR wants a rejecting promise; unwrap the Result at this boundary.
    async () => {
      if (params.none) throw new Error("No busy times to read");
      const result = await BusyTimesApi.get(params.val);
      if (result.isErr()) throw result.error;
      return result.value;
    },
    UNUSED_DEFAULT,
    // Sessions with other people send the viewer no events, so each look refetches behind the cached one.
    { revalidateIfStale: true }
  );
  const times = loaded.some ? loaded.val : undefined;
  const failed = Boolean(isError);
  return useMemo(() => {
    if (times) return { kind: "loaded", times };
    return { kind: failed ? "error" : "loading" };
  }, [times, failed]);
}
