import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/settings/page";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { RelationshipRole } from "@/types/relationship-role";

const h = vi.hoisted(() => ({
  redirect: vi.fn(),
  organizationId: "org-1" as string | null,
  list: { relationships: [] as unknown[], isLoading: false, isError: undefined as unknown },
  memberships: { organizations: [{}] as unknown[], isLoading: false, isError: undefined as unknown },
  lastKnown: false,
}));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: h.organizationId }),
}));
vi.mock("@/lib/api/organizations", () => ({ useOrganizationList: () => h.memberships }));
vi.mock("@/lib/api/coaching-relationships", () => ({ useCoachingRelationshipList: () => h.list }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({ canScheduleSessions: h.lastKnown }),
}));

const relationship = (can_schedule_sessions: boolean) =>
  ({
    viewer: { role: RelationshipRole.Coach, can_schedule_sessions, sees_all_actions: false },
  }) as CoachingRelationshipWithUserNames;

const SCHEDULING = "/settings/preferences";
const NOTIFICATIONS = "/settings/notifications";

describe("SettingsPage", () => {
  beforeEach(() => {
    h.redirect.mockClear();
    h.organizationId = "org-1";
    h.list = { relationships: [], isLoading: false, isError: undefined };
    h.memberships = { organizations: [{}], isLoading: false, isError: undefined };
    h.lastKnown = false;
  });

  it("opens Scheduling for someone who can schedule, whatever was stored", () => {
    h.list.relationships = [relationship(false), relationship(true)];
    render(<SettingsPage />);
    expect(h.redirect).toHaveBeenCalledWith(SCHEDULING);
  });

  it("opens Notifications for someone who can't schedule, whatever was stored", () => {
    h.lastKnown = true;
    h.list.relationships = [relationship(false)];
    render(<SettingsPage />);
    expect(h.redirect).toHaveBeenCalledWith(NOTIFICATIONS);
  });

  it("waits for the organization and its relationships", () => {
    h.organizationId = null;
    h.memberships = { organizations: [], isLoading: true, isError: undefined };
    const { rerender } = render(<SettingsPage />);
    h.memberships = { organizations: [{}], isLoading: false, isError: undefined };
    rerender(<SettingsPage />);
    h.organizationId = "org-1";
    h.list.isLoading = true;
    rerender(<SettingsPage />);
    expect(h.redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["belongs to no organization", undefined],
    ["can't load their organizations", new Error("down")],
  ])("opens Notifications for someone who %s", (_, isError) => {
    h.organizationId = null;
    h.memberships = { organizations: [], isLoading: false, isError };
    render(<SettingsPage />);
    expect(h.redirect).toHaveBeenCalledWith(NOTIFICATIONS);
  });

  it("goes by the last known answer when the relationships can't load", () => {
    h.lastKnown = true;
    h.list.isError = new Error("down");
    render(<SettingsPage />);
    expect(h.redirect).toHaveBeenCalledWith(SCHEDULING);
  });
});
