import { type ReactNode, useEffect } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import CoachingSessionsPage from "@/app/coaching-sessions/[id]/page";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { server } from "@/test-utils/msw-server";
import { TestProviders } from "@/test-utils/providers";
import { None, Some } from "@/types/option";
import { COACHEE_VIEWER, createMockMoveRequest, createMockRelationship, createMockSession } from "../../test-utils";
import { mark } from "../../test-utils/move-requests";

// The page with its real session read, header mark and cancelled latch, left and opened again in one tab.

const h = vi.hoisted(() => ({ editorMounts: 0, refreshRelationship: vi.fn() }));
const RELATIONSHIP = createMockRelationship({ viewer: COACHEE_VIEWER });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({ id: "session-1" }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/coaching-sessions/session-1",
}));
vi.mock("@/site.config", async (importOriginal) => {
  const { siteConfig } = await importOriginal<typeof import("@/site.config")>();
  return { siteConfig: { ...siteConfig, env: { ...siteConfig.env, backendServiceURL: "http://localhost:4000" } } };
});
vi.mock("@/components/providers", async () => {
  const { SWRConfig } = await import("swr");
  const { UiPreferencesStoreProvider } = await import("@/lib/providers/ui-preferences-state-store-provider");
  return {
    Providers: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <UiPreferencesStoreProvider>{children}</UiPreferencesStoreProvider>
      </SWRConfig>
    ),
  };
});
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-2", isLoggedIn: true, userSession: { id: "user-2", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({
  useUserTimezone: () => "America/Chicago",
  useProfileTimezone: () => "America/Chicago",
}));
vi.mock("@/lib/hooks/use-sync-organization-from-session", () => ({ useSyncOrganizationFromSession: vi.fn() }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: () => ({
    currentCoachingRelationshipId: RELATIONSHIP.id,
    currentCoachingRelationship: RELATIONSHIP,
    setCurrentCoachingRelationshipId: vi.fn(),
    refresh: h.refreshRelationship,
  }),
}));
vi.mock("@/lib/hooks/use-current-relationship-role", () => ({
  useCurrentRelationshipRole: () => ({ controlsRecording: false, relationship_role: None }),
}));
vi.mock("@/lib/hooks/use-transcription-toasts", () => ({ useTranscriptionToasts: vi.fn() }));
vi.mock("@/lib/api/meeting-recordings", () => ({ useMeetingRecording: () => ({ recording: null }) }));
vi.mock("@/lib/api/transcriptions", () => ({ useTranscription: () => ({ transcription: null }) }));
vi.mock("@/lib/api/goals", () => ({ useGoalsBySession: () => ({ goals: [] }) }));
vi.mock("@/lib/api/coaching-session-topics", () => ({ useCoachingSessionTopicList: () => ({ topics: [] }) }));
vi.mock("@/components/ui/coaching-sessions/editor-cache-context", () => ({
  EditorCacheProvider: ({ children }: { children: ReactNode }) => children,
  useEditorCache: () => ({ presenceState: null }),
}));
vi.mock("@/lib/hooks/use-media-query", () => ({ useMediaQuery: () => Some(true) }));
vi.mock("@/components/ui/coaching-sessions/session-header-menu", () => ({ SessionHeaderMenu: () => null }));
vi.mock("@/components/ui/coaching-sessions/join-meeting-button", () => ({ JoinMeetingButton: () => null }));
vi.mock("@/components/ui/coaching-sessions/coaching-session-progress-line", () => ({
  CoachingSessionProgress: () => null,
}));
vi.mock("@/components/ui/coaching-sessions/coaching-session-panel", () => ({
  // As the panel's own parts do: each reads the session, and may mount later than the page.
  CoachingSessionPanel: () => {
    useCurrentCoachingSession();
    return null;
  },
}));
vi.mock("@/components/ui/coaching-sessions/coaching-tabs-container", () => ({
  CoachingTabsContainer: () => {
    useEffect(() => {
      h.editorMounts += 1;
    }, []);
    return null;
  },
}));

const TITLE = "Quarterly goals";
const NOW = new Date("2026-08-17T15:00:00Z");
const START = "2026-08-20T15:00:00";
const PENDING = createMockMoveRequest({ coaching_session_id: "session-1", requested_start: START });

let reads: number;
let respond: () => Response | Promise<Response>;

const served = (overrides: object = {}) =>
  HttpResponse.json({
    data: {
      ...createMockSession({ date: START, coaching_relationship_id: RELATIONSHIP.id }),
      title: TITLE,
      move_request: null,
      ...overrides,
    },
  });
const asked = () => served({ move_request: { ...PENDING, note: null, created_at: "2026-08-17T15:00:00Z" } });

/** Holds the next read until the returned function lets it answer. */
function holdRead(answer: () => Response) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  respond = () => held.then(answer);
  return () => act(async () => release());
}

/** Opens the page, leaves it, and opens it again with `answer` held as the refetch's reply. */
async function revisit(answer: () => Response) {
  const tree = (open: boolean) => <TestProviders>{open && <CoachingSessionsPage />}</TestProviders>;
  const { rerender } = render(tree(true));
  await screen.findByText(TITLE);
  expect(reads).toBe(1);
  rerender(tree(false));
  const release = holdRead(answer);
  h.editorMounts = 0;
  rerender(tree(true));
  await waitFor(() => expect(reads).toBe(2));
  return release;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  reads = 0;
  respond = () => served();
  server.use(
    http.get("http://localhost:4000/coaching_sessions/session-1", () => {
      reads += 1;
      return respond();
    })
  );
});

afterEach(() => vi.useRealTimers());

describe("returning to a session page", () => {
  it("shows the cached session at once, then what changed while it was away, from one read", async () => {
    const release = await revisit(asked);
    expect(screen.getByText(TITLE)).toBeInTheDocument();
    expect(mark()).not.toBeInTheDocument();
    await release();
    await waitFor(() => expect(mark()).toBeInTheDocument());
    expect(reads).toBe(2);
    expect(h.editorMounts).toBe(1);
  });

  it("keeps a title being typed when the refetch lands", async () => {
    const release = await revisit(asked);
    fireEvent.click(screen.getByRole("button", { name: "Edit title" }));
    const field = screen.getByRole("textbox", { name: "Session title" });
    fireEvent.change(field, { target: { value: "Half typed" } });
    await release();
    await waitFor(() => expect(mark()).toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Session title" })).toBe(field);
    expect(field).toHaveValue("Half typed");
  });

  it("turns to the cancelled state in place when it was cancelled meanwhile", async () => {
    const release = await revisit(() => HttpResponse.json({ details: { reason: "cancelled" } }, { status: 410 }));
    await release();
    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText(TITLE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit title" })).not.toBeInTheDocument();
    expect(h.editorMounts).toBe(1);
  });
});
