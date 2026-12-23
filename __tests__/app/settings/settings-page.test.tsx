import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/settings/page";

const auth = vi.hoisted(() => ({ canScheduleSessions: false }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector(auth),
}));

const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ redirect }));

describe("SettingsPage", () => {
  beforeEach(() => redirect.mockClear());

  it.each([
    { canScheduleSessions: true, page: "/settings/preferences" },
    { canScheduleSessions: false, page: "/settings/notifications" },
  ])("opens $page when canScheduleSessions is $canScheduleSessions", ({ canScheduleSessions, page }) => {
    auth.canScheduleSessions = canScheduleSessions;
    render(<SettingsPage />);
    expect(redirect).toHaveBeenCalledWith(page);
  });
});
