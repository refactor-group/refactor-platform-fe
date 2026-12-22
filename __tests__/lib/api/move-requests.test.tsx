import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { SWRConfig } from "swr";
import { DateTime } from "ts-luxon";
import { CoachingRelationshipApi } from "@/lib/api/coaching-relationships";
import { MoveRequestApi, useBusyTimes } from "@/lib/api/move-requests";
import { server } from "@/test-utils/msw-server";
import { RelationshipKind } from "@/types/coaching-relationship";
import { MoveRequestFailure, moveRequestFailureOf } from "@/types/move-request";
import { None, Some, type Option } from "@/types/option";
import type { DateWindow } from "@/types/busy-times";
import { createMockRelationship } from "../../test-utils";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const BASE = "http://localhost:4000";
const SESSION = `${BASE}/coaching_sessions/s-1`;
const START = "2026-08-20T20:00:00";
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

const chicago = (iso: string) => DateTime.fromISO(iso, { zone: "America/Chicago" });
const NOVEMBER: DateWindow = { from: chicago("2026-11-01"), to: chicago("2026-12-01") };
const BUSY = { from: "2026-11-01T05:00:00", to: "2026-12-01T06:00:00", busy: [] };

describe("MoveRequestApi", () => {
  it.each([
    ["without a note", { requested_start: START }],
    ["with a note", { requested_start: START, note: "Dentist" }],
  ])("creates a request %s", async (_, body) => {
    const requests = recordAll({});
    expect((await MoveRequestApi.create("s-1", body)).isOk()).toBe(true);
    expect(requests).toEqual([{ method: "POST", url: `${SESSION}/move_requests`, body }]);
  });

  it.each([
    ["withdraw", MoveRequestApi.withdraw],
    ["accept", MoveRequestApi.accept],
    ["decline", MoveRequestApi.decline],
    ["seen", MoveRequestApi.markSeen],
  ])("posts to %s", async (path, send) => {
    const requests = recordAll({});
    expect((await send("s-1", "mr-1")).isOk()).toBe(true);
    expect(requests).toEqual([{ method: "POST", url: `${SESSION}/move_requests/mr-1/${path}`, body: {} }]);
  });

  it("hands back a refusal whose reason can be read", async () => {
    server.use(
      http.post(`${SESSION}/move_requests`, () =>
        HttpResponse.json({ details: { reason: "requested_start_in_past" } }, { status: 422 })
      )
    );
    const result = await MoveRequestApi.create("s-1", { requested_start: START });
    expect(moveRequestFailureOf(result._unsafeUnwrapErr())).toBe(MoveRequestFailure.RequestedStartInPast);
  });

  it("reads busy times for the window, as naive UTC", async () => {
    const requests = recordAll(BUSY);
    await MoveRequestApi.busyTimes("s-1", NOVEMBER);
    const url = new URL(requests[0].url);
    expect(requests[0].method).toBe("GET");
    expect(`${url.origin}${url.pathname}`).toBe(`${SESSION}/busy_times`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ from: "2026-11-01T05:00:00", to: "2026-12-01T06:00:00" });
  });
});

describe("useBusyTimes", () => {
  const fresh = ({ children }: { children: ReactNode }) => (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
  );
  const render = (window: Option<DateWindow>) =>
    renderHook((shown: Option<DateWindow>) => useBusyTimes("s-1", shown), { wrapper: fresh, initialProps: window });

  it("asks for nothing without a window, then loads one", async () => {
    const requests = recordAll(BUSY);
    const { result, rerender } = render(None);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requests).toEqual([]);
    rerender(Some(NOVEMBER));
    await waitFor(() => expect(result.current.kind).toBe("loaded"));
    expect(requests).toHaveLength(1);
  });

  it("is an error when the reply can't be read", async () => {
    recordAll({ busy: [{}] });
    const { result } = render(Some(NOVEMBER));
    await waitFor(() => expect(result.current).toEqual({ kind: "error" }));
  });
});

describe("a relationship write", () => {
  const relationship = { ...createMockRelationship(), reschedule_notice_hours: 24 };

  it("never sends the notice hours", async () => {
    const requests = recordAll(relationship);
    const created = await CoachingRelationshipApi.createNested("org-1", {
      coach_id: "user-1",
      coachee_id: "user-2",
      kind: RelationshipKind.Coaching,
    });
    expect(created.reschedule_notice_hours).toEqual(Some(24));
    await CoachingRelationshipApi.changeKind("org-1", "rel-1", { kind: RelationshipKind.Colleague, confirmed: true });
    expect(requests.map((r) => r.body)).toEqual([
      { coach_id: "user-1", coachee_id: "user-2", kind: "coaching" },
      { kind: "colleague", confirmed: true },
    ]);
  });
});
