import { describe, it, expect, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { http, HttpResponse } from "msw";
import { server } from "@/test-utils/msw-server";
import { ActionReviewApi } from "@/lib/api/action-reviews";
import type { WireInstant } from "@/types/wire-instant";
import { EntityApiError } from "@/types/general";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const REVIEW_URL = "http://localhost:4000/actions/a-1/review";
const SHOWN = "2026-12-09T18:05:37.806964Z" as WireInstant;

const respond = (previous: string | null, last: object = { last_reviewed_at: "2026-12-09T15:00:00Z" }) => {
  const requests: Request[] = [];
  server.use(
    http.post(REVIEW_URL, ({ request }) => {
      requests.push(request);
      return HttpResponse.json({
        status_code: 200,
        data: { previous_last_reviewed_at: previous, ...last },
      });
    })
  );
  return requests;
};

const okValue = async () => (await ActionReviewApi.markReviewed("a-1", SHOWN))._unsafeUnwrap();

describe("ActionReviewApi.markReviewed", () => {
  it("POSTs the shown version's exact microsecond string to the action's /review sub-route", async () => {
    const requests = respond(null);
    expect((await ActionReviewApi.markReviewed("a-1", SHOWN)).isOk()).toBe(true);
    expect(requests).toHaveLength(1);
    expect(await requests[0].json()).toEqual({ updated_at: "2026-12-09T18:05:37.806964Z" });
  });

  it("wraps a present previous marker in Some", async () => {
    respond("2026-12-01T09:00:00Z");
    const r = await okValue();
    expect(r.previousLastReviewedAt.some && r.previousLastReviewedAt.val.toMillis()).toBe(
      DateTime.fromISO("2026-12-01T09:00:00Z").toMillis()
    );
    expect(r.lastReviewedAt.toMillis()).toBe(DateTime.fromISO("2026-12-09T15:00:00Z").toMillis());
  });

  it("maps a null previous marker (first review) to None", async () => {
    respond(null);
    expect((await okValue()).previousLastReviewedAt.none).toBe(true);
  });

  it("returns an Err carrying the HTTP failure", async () => {
    server.use(http.post(REVIEW_URL, () => HttpResponse.json({ message: "nope" }, { status: 500 })));
    const e = (await ActionReviewApi.markReviewed("a-1", SHOWN))._unsafeUnwrapErr();
    expect(e).toBeInstanceOf(EntityApiError);
    expect(e).toMatchObject({ method: "POST", url: REVIEW_URL, status: 500 });
  });

  it.each([["missing", {}], ["invalid", { last_reviewed_at: "not-a-date" }]])(
    "returns an Err for a %s last_reviewed_at instead of inventing one",
    async (_, last) => {
      respond(null, last);
      const now = vi.spyOn(DateTime, "now");
      const e = (await ActionReviewApi.markReviewed("a-1", SHOWN))._unsafeUnwrapErr();
      expect(e).toBeInstanceOf(EntityApiError);
      expect(e).toMatchObject({ method: "POST", url: REVIEW_URL });
      expect(e.originalError.message).toBe("Invalid last_reviewed_at");
      expect(now).not.toHaveBeenCalled();
      now.mockRestore();
    }
  );
});
