import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { http, HttpResponse } from "msw";
import { SWRConfig } from "swr";
import { server } from "@/test-utils/msw-server";
import { NotificationSettingsSection } from "@/components/ui/settings/notification-settings-section";
import { toast } from "@/lib/toast";

vi.mock("@/site.config", () => ({
  siteConfig: {
    env: {
      backendServiceURL: "http://localhost:4000",
      backendApiVersion: "1.0.0-test",
    },
  },
}));

vi.mock("@/lib/toast", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({ userId: "user-1" }),
}));

const SETTINGS_URL = "http://localhost:4000/users/user-1/notification_settings";

const settings = (enabled: boolean, reminderEnabled = true) =>
  HttpResponse.json({
    status_code: 200,
    data: {
      suggested_actions_email_enabled: enabled,
      action_due_reminder_email_enabled: reminderEnabled,
    },
  });

function Fresh({ children }: { children: ReactNode }) {
  return <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>;
}

const renderSection = () =>
  render(
    <Fresh>
      <NotificationSettingsSection />
    </Fresh>
  );

const emailSwitch = () => screen.getByRole("switch", { name: "Suggested actions" });
const reminderSwitch = () => screen.getByRole("switch", { name: "Action due reminders" });

describe("NotificationSettingsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the saved choice once loaded", async () => {
    server.use(http.get(SETTINGS_URL, () => settings(false)));
    renderSection();
    await waitFor(() => expect(emailSwitch()).toBeEnabled());
    expect(emailSwitch()).not.toBeChecked();
  });

  it("sends only the changed field, without a success toast", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get(SETTINGS_URL, () => settings(true)),
      http.put(SETTINGS_URL, async ({ request }) => {
        bodies.push(await request.json());
        return settings(false);
      })
    );
    renderSection();
    await waitFor(() => expect(emailSwitch()).toBeChecked());

    await userEvent.click(emailSwitch());

    expect(emailSwitch()).not.toBeChecked();
    await waitFor(() => expect(bodies).toEqual([{ suggested_actions_email_enabled: false }]));
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows the saved reminder choice next to the suggested-actions one", async () => {
    server.use(http.get(SETTINGS_URL, () => settings(true, false)));
    renderSection();
    await waitFor(() => expect(reminderSwitch()).toBeEnabled());
    expect(reminderSwitch()).not.toBeChecked();
    expect(emailSwitch()).toBeChecked();
  });

  it("sends only the reminder field when its switch flips", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get(SETTINGS_URL, () => settings(true, true)),
      http.put(SETTINGS_URL, async ({ request }) => {
        bodies.push(await request.json());
        return settings(true, false);
      })
    );
    renderSection();
    await waitFor(() => expect(reminderSwitch()).toBeChecked());

    await userEvent.click(reminderSwitch());

    expect(reminderSwitch()).not.toBeChecked();
    expect(emailSwitch()).toBeChecked();
    await waitFor(() => expect(bodies).toEqual([{ action_due_reminder_email_enabled: false }]));
  });

  it("shows reminders off and snaps back after a 422 from a backend without the field", async () => {
    server.use(
      http.get(SETTINGS_URL, () =>
        HttpResponse.json({ status_code: 200, data: { suggested_actions_email_enabled: true } })
      ),
      http.put(SETTINGS_URL, () => HttpResponse.json({ status_code: 422 }, { status: 422 }))
    );
    renderSection();
    await waitFor(() => expect(reminderSwitch()).toBeEnabled());
    expect(reminderSwitch()).not.toBeChecked();

    await userEvent.click(reminderSwitch());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't save that change · Try again"));
    expect(reminderSwitch()).not.toBeChecked();
  });

  it("holds the other switch while one save is in flight", async () => {
    let puts = 0;
    server.use(
      http.get(SETTINGS_URL, () => settings(true)),
      http.put(SETTINGS_URL, async () => {
        puts += 1;
        await new Promise(() => {});
        return settings(false);
      })
    );
    renderSection();
    await waitFor(() => expect(emailSwitch()).toBeChecked());

    await userEvent.click(emailSwitch());
    await waitFor(() => expect(puts).toBe(1));
    await userEvent.click(reminderSwitch());

    expect(puts).toBe(1);
    expect(reminderSwitch()).toBeChecked();
  });

  it("ignores a second flip until the first save lands", async () => {
    let puts = 0;
    let land = () => {};
    server.use(
      http.get(SETTINGS_URL, () => settings(true)),
      http.put(SETTINGS_URL, async () => {
        puts += 1;
        await new Promise<void>((resolve) => (land = resolve));
        return settings(false);
      })
    );
    renderSection();
    await waitFor(() => expect(emailSwitch()).toBeChecked());

    await userEvent.click(emailSwitch());
    await waitFor(() => expect(puts).toBe(1));
    await userEvent.click(emailSwitch());
    expect(puts).toBe(1);
    expect(emailSwitch()).not.toBeChecked();

    land();
    // Once the save lands, the switch takes clicks again.
    await waitFor(async () => {
      await userEvent.click(emailSwitch());
      expect(puts).toBe(2);
    });
  });

  it("puts the switch back when the save fails", async () => {
    server.use(
      http.get(SETTINGS_URL, () => settings(true)),
      http.put(SETTINGS_URL, () => HttpResponse.json({ status_code: 500 }, { status: 500 }))
    );
    renderSection();
    await waitFor(() => expect(emailSwitch()).toBeChecked());

    await userEvent.click(emailSwitch());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't save that change · Try again"));
    expect(emailSwitch()).toBeChecked();
  });

  it("says so when the settings can't load", async () => {
    server.use(http.get(SETTINGS_URL, () => HttpResponse.json({ status_code: 500 }, { status: 500 })));
    renderSection();
    expect(
      await screen.findByText(/Couldn't load your notification settings/)
    ).toBeInTheDocument();
  });
});
