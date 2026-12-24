import { vi } from "vitest";
import { None } from "@/types/option";
import { mockTimezoneDisplay } from "./timezone-display";

// What a test of the whole dashboard leaves out. Import it first, so these are in place before the dashboard loads.

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => mockTimezoneDisplay({ awayZone: None }) }));
vi.mock("@/lib/hooks/use-working-hours", () => ({ useWorkingHours: () => ({ start: 9 * 60, end: 17 * 60 }) }));
vi.mock("@/lib/hooks/use-week-edges", () => ({ useWeekEdges: () => ({ hasEarlier: true }) }));
vi.mock("@/lib/hooks/use-move-session", () => ({ useMoveSession: () => vi.fn() }));
vi.mock("@/components/ui/dashboard/use-session-actions", () => ({
  useSessionActions: () => ({ run: vi.fn(), dialogs: {} }),
}));
vi.mock("@/components/ui/dashboard/session-action-dialogs", () => ({ SessionActionDialogs: () => null }));
vi.mock("@/lib/providers/your-tasks-dialog-store-provider", () => ({ useYourTasksDialogStore: () => vi.fn() }));
vi.mock("@/components/ui/dashboard/next-session-card", () => ({ NextSessionCard: () => null }));
vi.mock("@/components/ui/dashboard/goals-overview-card", () => ({ GoalsOverviewCard: () => null }));
vi.mock("@/components/ui/dashboard/your-tasks-cards", () => ({ YourTasksCards: () => null }));
vi.mock("@/lib/hooks/use-session-move-requests", () => ({
  useSessionMoveRequests: () => ({ requests: [], review: vi.fn(), open: None, reviewing: false }),
}));
