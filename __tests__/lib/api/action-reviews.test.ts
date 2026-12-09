import { describe, it, expect, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { http, HttpResponse } from "msw";
import { server } from "@/test-utils/msw-server";
import { ActionReviewApi } from "@/lib/api/action-reviews";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const REVIEW_URL = "http://localhost:4000/actions/a-1/review";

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

describe("ActionReviewApi.markReviewed", () => {
  it("POSTs to the action's /review sub-route with no body", async () => {
    const requests = respond(null);
    await ActionReviewApi.markReviewed("a-1");
    expect(requests).toHaveLength(1);
    expect(await requests[0].text()).toBe("");
  });

  it("wraps a present previous marker in Some", async () => {
    respond("2026-12-01T09:00:00Z");
    const r = await ActionReviewApi.markReviewed("a-1");
    expect(r.previousLastReviewedAt.some && r.previousLastReviewedAt.val.toMillis()).toBe(
      DateTime.fromISO("2026-12-01T09:00:00Z").toMillis()
    );
    expect(r.lastReviewedAt.toMillis()).toBe(DateTime.fromISO("2026-12-09T15:00:00Z").toMillis());
  });

  it("maps a null previous marker (first review) to None", async () => {
    respond(null);
    const r = await ActionReviewApi.markReviewed("a-1");
    expect(r.previousLastReviewedAt.none).toBe(true);
  });

  it.each([["missing", {}], ["invalid", { last_reviewed_at: "not-a-date" }]])(
    "rejects a %s last_reviewed_at instead of inventing one",
    async (_, last) => {
      respond(null, last);
      const now = vi.spyOn(DateTime, "now");
      await expect(ActionReviewApi.markReviewed("a-1")).rejects.toThrow("Invalid last_reviewed_at");
      expect(now).not.toHaveBeenCalled();
      now.mockRestore();
    }
  );
});
