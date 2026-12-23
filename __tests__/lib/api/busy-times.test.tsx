import { beforeEach, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { BusyTimesApi, useBusyTimes } from "@/lib/api/busy-times";
import { server } from "@/test-utils/msw-server";
import type { DateWindow } from "@/types/busy-times";
import { type Option, None, Some } from "@/types/option";
import { FreshCache } from "../../test-utils/move-requests";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const BASE = "http://localhost:4000";
const READ = { from: "2026-11-01T05:00:00", to: "2026-12-01T06:00:00", busy: [] };
const chicago = (iso: string) => DateTime.fromISO(iso, { zone: "America/Chicago" });
const NOVEMBER: DateWindow = { from: chicago("2026-11-01"), to: chicago("2026-12-01") };

let urls: string[];

function answer(data: unknown) {
  server.use(
    http.get(`${BASE}/*`, ({ request }) => {
      urls.push(decodeURIComponent(request.url));
      return HttpResponse.json({ data });
    })
  );
}

beforeEach(() => {
  urls = [];
});

it.each<[string, Option<string>, string]>([
  ["leaving out a session", Some("s-1"), "&except_session_id=s-1"],
  ["with no session to leave out", None, ""],
])("asks by relationship in naive UTC, %s", async (_, exceptSessionId, except) => {
  answer(READ);
  const result = await BusyTimesApi.get({ relationshipId: "r-1", exceptSessionId, window: NOVEMBER });
  expect(result.isOk()).toBe(true);
  expect(urls).toEqual([
    `${BASE}/coaching_relationships/r-1/busy_times?from=2026-11-01T05:00:00&to=2026-12-01T06:00:00${except}`,
  ]);
});

it("reads busy times it can't parse as an error, not as free", async () => {
  answer({ busy: [{}] });
  const { result } = renderHook(
    () => useBusyTimes({ relationshipId: "r-1", exceptSessionId: None, window: Some(NOVEMBER) }),
    { wrapper: FreshCache }
  );
  await waitFor(() => expect(result.current).toEqual({ kind: "error" }));
});
