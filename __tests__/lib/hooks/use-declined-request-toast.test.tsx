import { StrictMode, type ReactNode } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarClock } from "lucide-react";
import { http, HttpResponse } from "msw";
import { SWRConfig } from "swr";
import { Toaster } from "@/components/ui/sonner";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { useDeclinedRequestToast } from "@/lib/hooks/use-declined-request-toast";
import { ToastActionsLayout } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import { type MoveRequest, MoveRequestStatus } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";
import { COACHEE_VIEWER, createMockMoveRequest, createMockRelationship, createMockSession } from "../../test-utils";

const h = vi.hoisted(() => ({ userId: "user-2", toast: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: h.userId }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => "America/Chicago" }));
vi.mock("@/lib/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/toast")>()),
  toast: Object.assign(h.toast, { dismiss: h.dismiss }),
}));

const SESSION_URL = "http://localhost:4000/coaching_sessions/session-1";
const MESSAGE = "Jim declined your request to move this session to Thu, Aug 20 at 3:00 PM.";
const RELATIONSHIP = createMockRelationship(
  { viewer: COACHEE_VIEWER },
  { coach: { first_name: "Jim", last_name: "Hodapp" } }
);
const DECLINED = createMockMoveRequest({ status: MoveRequestStatus.Declined });

let seen: string[];
const mockSeen = (status = 204) =>
  server.use(
    http.post(`${SESSION_URL}/move_requests/:id/seen`, ({ params }) => {
      seen.push(String(params.id));
      return new HttpResponse(null, { status });
    })
  );

interface Props {
  request?: Option<MoveRequest>;
  cancelled?: boolean;
}

const loadedWith = (request: Option<MoveRequest>) =>
  Some({ session: createMockSession({ move_request: request }), relationship: RELATIONSHIP });

const visit = (initialProps: Props = {}) =>
  renderHook(({ request = Some(DECLINED), cancelled = false }: Props) => useDeclinedRequestToast(loadedWith(request), cancelled), {
    initialProps,
    wrapper: StrictMode,
  });

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
/** What the toast does when the person closes it. */
const closeToast = () => act(async () => h.toast.mock.calls[0][1].onDismiss());

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.userId = "user-2";
  h.toast.mockReturnValue("toast-1");
  seen = [];
  mockSeen();
});

describe("useDeclinedRequestToast", () => {
  it("shows once, until closed, under StrictMode and refetches", async () => {
    const { rerender } = visit();
    await settle();
    // A refetch hands back an equal request in a new object.
    rerender({ request: Some({ ...DECLINED }) });
    await settle();
    expect(h.toast.mock.calls).toEqual([
      [
        MESSAGE,
        {
          icon: CalendarClock,
          duration: Infinity,
          actionsLayout: ToastActionsLayout.WrapBelow,
          action: { label: "Got it", onClick: expect.any(Function) },
          onDismiss: expect.any(Function),
        },
      ],
    ]);
    expect(h.dismiss).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
  });

  it("marks the request seen once closed, and stays gone for the visit", async () => {
    const { rerender } = visit();
    await settle();
    await closeToast();
    await waitFor(() => expect(seen).toEqual(["mr-1"]));
    rerender({ request: None });
    rerender({ request: Some({ ...DECLINED }) });
    await settle();
    expect(h.toast).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["mr-1"]);
  });

  it("goes without being marked seen when the page is left, and returns next visit", async () => {
    const { unmount } = visit();
    await settle();
    unmount();
    expect(h.dismiss).toHaveBeenCalledWith("toast-1");
    visit();
    await settle();
    expect(h.toast).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([]);
  });

  it("goes once a new request is sent", async () => {
    const { rerender } = visit();
    await settle();
    rerender({ request: Some(createMockMoveRequest({ id: "mr-2" })) });
    expect(h.dismiss).toHaveBeenCalledWith("toast-1");
    await settle();
    expect(h.toast).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([]);
  });

  it.each<[string, Props, string]>([
    ["a pending request", { request: Some(createMockMoveRequest()) }, "user-2"],
    ["no request", { request: None }, "user-2"],
    ["a cancelled session", { cancelled: true }, "user-2"],
    ["someone else's request", {}, "user-1"],
  ])("says nothing for %s", async (_, props, userId) => {
    h.userId = userId;
    visit(props);
    await settle();
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("stays silent when marking it seen fails, logging only the reason", async () => {
    mockSeen(500);
    visit();
    await settle();
    await closeToast();
    await waitFor(() =>
      expect(vi.mocked(console.error).mock.calls).toEqual([["Failed to mark a declined request seen:", "other"]])
    );
    expect(h.toast).toHaveBeenCalledTimes(1);
  });
});

describe("closing the message", () => {
  // jsdom has no PointerEvent, so fireEvent.pointer* would drop clientX.
  const pointer = (target: HTMLElement, type: string, clientX: number) =>
    fireEvent(target, new MouseEvent(type, { bubbles: true, clientX, clientY: 100 }));
  const swipe = (target: HTMLElement) => {
    pointer(target, "pointerdown", 100);
    pointer(target, "pointermove", 250);
    pointer(target, "pointerup", 250);
  };

  it.each<[string, () => void]>([
    ["Got it", () => fireEvent.click(screen.getByRole("button", { name: "Got it" }))],
    ["a click", () => fireEvent.click(screen.getByText(MESSAGE))],
    ["a swipe", () => swipe(screen.getByText(MESSAGE))],
    ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
  ])("with %s marks the request seen once", async (_, close) => {
    const { toast } = await vi.importActual<typeof import("@/lib/toast")>("@/lib/toast");
    h.toast.mockImplementation(toast);
    h.dismiss.mockImplementation(toast.dismiss);
    render(<Toaster theme="light" />);
    const { unmount } = visit();
    await screen.findByText(MESSAGE);
    close();
    await waitFor(() => expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument());
    unmount();
    await settle();
    expect(seen).toEqual(["mr-1"]);
  });
});

describe("the cached session", () => {
  function Page() {
    const { loadedCoachingSession: session } = useCoachingSession("session-1", { revalidateOnMount: true });
    useDeclinedRequestToast(session.some ? Some({ session: session.val, relationship: RELATIONSHIP }) : None, false);
    return <p>{session.some && session.val.move_request.some ? "declined" : "clear"}</p>;
  }

  it("forgets a seen request, so the next visit doesn't flash it before its refetch lands", async () => {
    let refetchHeld = false;
    server.use(
      http.get(SESSION_URL, async () => {
        if (refetchHeld) await new Promise(() => {});
        const request = { ...DECLINED, note: null, created_at: "2026-08-17T15:00:00Z" };
        return HttpResponse.json({ data: { ...createMockSession(), title: null, move_request: request } });
      })
    );
    const cache = new Map();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}>{children}</SWRConfig>
    );
    const { unmount } = render(<Page />, { wrapper });
    await screen.findByText("declined");
    await settle();
    await closeToast();
    await screen.findByText("clear");
    unmount();
    refetchHeld = true;
    render(<Page />, { wrapper });
    await settle();
    expect(screen.getByText("clear")).toBeInTheDocument();
    expect(h.toast).toHaveBeenCalledTimes(1);
  });
});
