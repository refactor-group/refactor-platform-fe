import "../../test-utils/backend-url";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import type { BusyTimesSubject } from "@/lib/api/busy-times";
import { usePersonBusyTimes } from "@/lib/hooks/use-person-busy-times";
import { server } from "@/test-utils/msw-server";
import { type Option, None, Some } from "@/types/option";
import { FreshCache } from "../../test-utils/move-requests";

const ZONE = "America/Chicago";
const at = (iso: string) => DateTime.fromISO(iso, { zone: ZONE });
const NOW = at("2026-08-17T10:00");
/** Where the backend stops covering, 90 days ahead. */
const HORIZON = "2026-11-15T16:00:00";
const JIM: BusyTimesSubject = { userId: "jim", exceptSessionId: None };

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: "me" }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => "America/Chicago" }));

let asked: string[];

beforeEach(() => {
  asked = [];
  server.use(
    http.get("*/users/:id/busy_times", ({ request, params }) => {
      const query = new URL(request.url).searchParams;
      const [from, to] = [query.get("from")!, query.get("to")!];
      asked.push(`${params.id} ${from.slice(0, 7)}`);
      // Across the end of August, so both months' reads hold it.
      const busy = [{ start: "2026-09-01T04:30:00", end: "2026-09-01T05:30:00" }];
      return HttpResponse.json({ data: { from, to: to > HORIZON ? HORIZON : to, busy } });
    })
  );
});

function render(shown: string, picked: string, subject: Option<BusyTimesSubject> = Some(JIM)) {
  return renderHook(
    // A new clock and new dates each render, as the dialogs pass.
    ({ minute }) =>
      usePersonBusyTimes(subject, Some({ shown: at(shown), picked: at(picked) }), NOW.plus({ minutes: minute })),
    { wrapper: FreshCache, initialProps: { minute: 0 } }
  );
}

it("answers each day by its own month's read, and holds a block in both once", async () => {
  const { result } = render("2026-09-01", "2026-08-20");
  expect(result.current.calendarOn(at("2026-08-20"))).toEqual({ kind: "checking" });
  await waitFor(() => expect(result.current.calendarOn(at("2026-08-20"))).toEqual({ kind: "known" }));
  await waitFor(() => expect(result.current.calendarOn(at("2026-09-30"))).toEqual({ kind: "known" }));
  expect(result.current.calendarOn(at("2026-10-01"))).toEqual({ kind: "notRead" });
  expect(asked.sort()).toEqual(["jim 2026-08", "jim 2026-09"]);
  expect(result.current.busy).toHaveLength(1);
});

it("knows the days up to where the backend stops, and asks for no month past it", async () => {
  const { result } = render("2026-11-01", "2026-12-01");
  await waitFor(() => expect(result.current.calendarOn(at("2026-11-14"))).toEqual({ kind: "known" }));
  expect(result.current.calendarOn(at("2026-11-15"))).toEqual({ kind: "unknown" });
  expect(result.current.calendarOn(at("2026-12-01"))).toEqual({ kind: "unknown" });
  expect(asked).toEqual(["jim 2026-11"]);
});

it("keeps the same calendar until a read changes it", async () => {
  const { result, rerender } = render("2026-08-01", "2026-08-20");
  await waitFor(() => expect(result.current.calendarOn(at("2026-08-20"))).toEqual({ kind: "known" }));
  const before = result.current;
  rerender({ minute: 1 });
  expect(result.current).toBe(before);
});

it.each<[string, Option<BusyTimesSubject>, string]>([
  ["nobody", None, "2026-08-20"],
  ["the viewer", Some({ ...JIM, userId: "me" }), "2026-08-20"],
  ["a month that's over", Some(JIM), "2026-07-20"],
])("reads nothing for %s", async (_, subject, day) => {
  const { result } = render(day, day, subject);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(result.current.calendarOn(at(day))).toEqual({ kind: "notRead" });
  expect(asked).toEqual([]);
});
