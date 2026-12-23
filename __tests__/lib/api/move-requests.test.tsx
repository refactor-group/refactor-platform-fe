import { describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { CoachingRelationshipApi } from "@/lib/api/coaching-relationships";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { server } from "@/test-utils/msw-server";
import { RelationshipKind } from "@/types/coaching-relationship";
import { None, Some } from "@/types/option";
import { createMockRelationship } from "../../test-utils";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const BASE = "http://localhost:4000";
const ok = (data: unknown) => HttpResponse.json({ status_code: 200, data });

/** Records every request the backend gets and answers each with `data`. */
function recordAll(data: unknown) {
  const requests: { method: string; url: string; body: unknown }[] = [];
  server.use(
    http.all(`${BASE}/*`, async ({ request }) => {
      const text = await request.text();
      requests.push({ method: request.method, url: request.url, body: text ? JSON.parse(text) : None });
      return ok(data);
    })
  );
  return requests;
}

it("withdraws a request", async () => {
  const requests = recordAll({});
  expect((await MoveRequestApi.withdraw("s-1", "mr-1")).isOk()).toBe(true);
  expect(requests).toEqual([
    { method: "POST", url: `${BASE}/coaching_sessions/s-1/move_requests/mr-1/withdraw`, body: {} },
  ]);
});

describe("a relationship write", () => {
  const relationship = { ...createMockRelationship(), reschedule_notice_hours: 24, default_coaching_session_duration_minutes: 45 };

  it("never sends the notice hours or the default length", async () => {
    const requests = recordAll(relationship);
    const created = await CoachingRelationshipApi.createNested("org-1", {
      coach_id: "user-1",
      coachee_id: "user-2",
      kind: RelationshipKind.Coaching,
    });
    expect(created.reschedule_notice_hours).toEqual(Some(24));
    expect(created.default_coaching_session_duration_minutes).toEqual(Some(45));
    await CoachingRelationshipApi.changeKind("org-1", "rel-1", { kind: RelationshipKind.Colleague, confirmed: true });
    expect(requests.map((r) => r.body)).toEqual([
      { coach_id: "user-1", coachee_id: "user-2", kind: "coaching" },
      { kind: "colleague", confirmed: true },
    ]);
  });
});
