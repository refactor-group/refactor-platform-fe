import { describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { CoachingSessionRequestApi } from "@/lib/api/coaching-session-requests";
import { server } from "@/test-utils/msw-server";
import { EntityApiError } from "@/types/entity-api-error";
import { None, Some } from "@/types/option";
import { refuse } from "../../test-utils/move-requests";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const BASE = "http://localhost:4000";
const START = "2026-01-08T21:00:00";
const WIRE = {
  id: "sr-1",
  coaching_relationship_id: "rel-1",
  organization_id: "org-1",
  requester_id: "user-2",
  requested_start: START,
  duration_minutes: 60,
  note: null,
  answer_note: null,
  status: "pending",
  coaching_session_id: null,
  created_at: "2026-01-05T15:00:00Z",
};

/** Records every request the backend gets. */
function record(answer: () => Response) {
  const requests: string[][] = [];
  server.use(
    http.all(`${BASE}/*`, async ({ request }) => {
      requests.push([request.method, request.url.replace(BASE, ""), await request.text()]);
      return answer();
    })
  );
  return requests;
}
const data = (value: unknown) => () => HttpResponse.json({ status_code: 200, data: value });

describe("list", () => {
  it.each([
    ["one organization", Some("org-1"), "?organization_id=org-1"],
    ["every organization", None, ""],
  ])("reads the user's requests in %s", async (_, organizationId, query) => {
    const requests = record(data([WIRE, { ...WIRE, id: "sr-2", status: "paused" }]));
    const result = await CoachingSessionRequestApi.list("user-2", organizationId);
    expect(result._unsafeUnwrap().map((r) => r.id)).toEqual(["sr-1"]);
    expect(requests).toEqual([["GET", `/users/user-2/coaching_session_requests${query}`, ""]]);
  });

  it("gives an unreadable answer as an error, not as no requests", async () => {
    record(data({}));
    expect((await CoachingSessionRequestApi.list("user-2", None))._unsafeUnwrapErr()).toBeInstanceOf(EntityApiError);
  });
});

describe("sending", () => {
  const { create, withdraw, accept, decline, markSeen } = CoachingSessionRequestApi;
  const CREATE = "/coaching_session_requests";

  it.each([
    ["create", () => create({ coaching_relationship_id: "rel-1", requested_start: START }), CREATE, { coaching_relationship_id: "rel-1", requested_start: START }],
    [
      "create with a note, replacing a request",
      () => create({ coaching_relationship_id: "rel-1", requested_start: START, note: "Hi", replaces_request_id: "sr-0" }),
      CREATE,
      { coaching_relationship_id: "rel-1", requested_start: START, note: "Hi", replaces_request_id: "sr-0" },
    ],
    ["withdraw", () => withdraw("sr-1"), "/coaching_session_requests/sr-1/withdraw", {}],
    ["accept", () => accept("sr-1"), "/coaching_session_requests/sr-1/accept", {}],
    ["decline", () => decline("sr-1", None), "/coaching_session_requests/sr-1/decline", {}],
    ["decline with a note", () => decline("sr-1", Some("Away")), "/coaching_session_requests/sr-1/decline", { note: "Away" }],
  ])("%s", async (_, send, url, body) => {
    const requests = record(data(WIRE));
    expect((await send()).isOk()).toBe(true);
    expect(requests).toEqual([["POST", url, JSON.stringify(body)]]);
  });

  it("marks an answer seen, which has no body in reply", async () => {
    const requests = record(() => new HttpResponse(null, { status: 204 }));
    expect((await markSeen("sr-1")).isOk()).toBe(true);
    expect(requests).toEqual([["POST", "/coaching_session_requests/sr-1/seen", "{}"]]);
  });

  it("gives a refusal as an EntityApiError", async () => {
    record(refuse(409, "session_request_not_pending"));
    expect((await accept("sr-1"))._unsafeUnwrapErr()).toMatchObject({ status: 409 });
  });
});
