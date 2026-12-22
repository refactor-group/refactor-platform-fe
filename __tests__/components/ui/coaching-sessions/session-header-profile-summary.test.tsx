import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateTime } from "ts-luxon";
import { SessionHeaderProfileSummary } from "@/components/ui/coaching-sessions/session-header-profile-summary";
import type { RelationshipActivityState } from "@/lib/api/relationship-activity";
import { None, Some } from "@/types/option";
import type { Participant } from "@/types/participant";
import { RelationshipRole } from "@/types/relationship-role";

let activity: RelationshipActivityState = { kind: "loading" };
const mockUseRelationshipActivity = vi.fn((..._args: unknown[]) => activity);

vi.mock("@/lib/api/relationship-activity", () => ({
  useRelationshipActivity: (...args: unknown[]) => mockUseRelationshipActivity(...args),
}));

const h = vi.hoisted(() => ({ desktop: true }));
vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: () => Some(h.desktop),
}));

// Monday Dec 21 2026, 2:18 PM in Chicago.
const NOW = DateTime.fromISO("2026-12-21T20:18:00Z", { zone: "utc" });

const participant = (overrides: Partial<Participant> = {}): Participant => ({
  id: "coachee-1",
  first_name: "Alex",
  last_name: "Chen",
  email: "alex@example.com",
  role: RelationshipRole.Coachee,
  is_member: true,
  timezone: Some("America/Chicago"),
  ...overrides,
});

interface RenderOptions extends Partial<Participant> {
  present?: boolean;
  now?: DateTime;
  zone?: string;
}

function renderSummary({ present = false, now = NOW, zone = "America/Chicago", ...overrides }: RenderOptions = {}) {
  render(
    <SessionHeaderProfileSummary
      participant={participant(overrides)}
      present={present}
      now={now}
      zone={zone}
      organizationId="org-1"
      relationshipId="rel-1"
    />
  );
}

async function open(name: string | RegExp = "Alex Chen") {
  await userEvent.click(screen.getByRole("button", { name }));
  return screen.getByRole("dialog", { name: "Alex Chen" });
}

// jsdom puts a space before the sr-only span; browsers don't.
const HERE_NOW = /^Alex Chen ?, here now$/;

const lastSeenRow = (dialog: HTMLElement) => within(dialog).getByText("Last seen").parentElement!;

beforeEach(() => {
  h.desktop = true;
  activity = { kind: "loading" };
  mockUseRelationshipActivity.mockClear();
});

describe("SessionHeaderProfileSummary", () => {
  it("is a button that opens a dialog", async () => {
    renderSummary();
    const pill = screen.getByRole("button", { name: "Alex Chen" });
    expect(pill).toHaveAttribute("aria-haspopup", "dialog");
    expect(pill).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(pill);
    expect(pill).toHaveAttribute("aria-expanded", "true");
  });

  it("names the pill with their presence", () => {
    renderSummary({ present: true });
    expect(screen.getByRole("button", { name: HERE_NOW })).toBeInTheDocument();
  });

  it("asks for activity only once open", async () => {
    renderSummary();
    expect(mockUseRelationshipActivity).toHaveBeenLastCalledWith("org-1", "rel-1", false);
    await open();
    expect(mockUseRelationshipActivity).toHaveBeenLastCalledWith("org-1", "rel-1", true);
  });

  it("shows the name, email, last seen and local time", async () => {
    activity = { kind: "loaded", activity: { user_id: "coachee-1", last_active_at: None } };
    renderSummary();
    const dialog = await open();
    expect(within(dialog).getByText("Alex Chen")).toBeInTheDocument();
    expect(within(dialog).getByText("alex@example.com")).toBeInTheDocument();
    expect(within(dialog).getByText("Last seen")).toBeInTheDocument();
    expect(within(dialog).getByText("Local time")).toBeInTheDocument();
  });

  describe("Last seen", () => {
    it("says Here now while present, even while loading", async () => {
      renderSummary({ present: true });
      const dialog = await open(HERE_NOW);
      expect(lastSeenRow(dialog)).toHaveTextContent("Here now");
    });

    it("says how long ago they were active", async () => {
      const at = NOW.minus({ hours: 2 });
      activity = { kind: "loaded", activity: { user_id: "coachee-1", last_active_at: Some(at) } };
      renderSummary();
      expect(lastSeenRow(await open())).toHaveTextContent("2 hours ago");
    });

    it("says Not yet when they've never been seen", async () => {
      activity = { kind: "loaded", activity: { user_id: "coachee-1", last_active_at: None } };
      renderSummary();
      expect(lastSeenRow(await open())).toHaveTextContent("Not yet");
    });

    it("shows the label with no value while loading", async () => {
      renderSummary();
      expect(lastSeenRow(await open()).textContent).toBe("Last seen");
    });

    it("reads the day in the viewer's zone", async () => {
      // Noon Dec 21 in Los Angeles; seen 6 PM Dec 19 there, which is Dec 20 in UTC.
      const now = DateTime.fromISO("2026-12-21T20:00:00Z", { zone: "utc" });
      const at = DateTime.fromISO("2026-12-20T02:00:00Z", { zone: "utc" });
      activity = { kind: "loaded", activity: { user_id: "coachee-1", last_active_at: Some(at) } };
      renderSummary({ now, zone: "America/Los_Angeles" });
      expect(lastSeenRow(await open())).toHaveTextContent("Dec 19");
    });

    it("hides the row for someone else's activity", async () => {
      activity = { kind: "loaded", activity: { user_id: "someone-else", last_active_at: None } };
      renderSummary();
      expect(within(await open()).queryByText("Last seen")).not.toBeInTheDocument();
    });

    it("hides the row when the read fails", async () => {
      activity = { kind: "failed" };
      renderSummary();
      expect(within(await open()).queryByText("Last seen")).not.toBeInTheDocument();
    });

    it("hides the row for a removed member, even while present", async () => {
      renderSummary({ present: true, is_member: false });
      expect(within(await open(HERE_NOW)).queryByText("Last seen")).not.toBeInTheDocument();
    });
  });

  describe("Local time", () => {
    it("shows their time and city", async () => {
      renderSummary();
      const row = within(await open()).getByText("Local time").parentElement!;
      expect(row).toHaveTextContent("2:18 PM · Chicago");
    });

    it("hides the row without a zone", async () => {
      renderSummary({ timezone: None });
      expect(within(await open()).queryByText("Local time")).not.toBeInTheDocument();
    });
  });

  it("closes on Escape and returns focus to the pill", async () => {
    renderSummary();
    await open();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Alex Chen" })).toHaveFocus();
  });

  it("opens as a popover at desktop width", async () => {
    renderSummary();
    const dialog = await open();
    expect(dialog).toHaveAttribute("data-side");
  });

  describe("on a phone", () => {
    beforeEach(() => {
      h.desktop = false;
    });

    it("opens a sheet titled with their name, holding the same rows", async () => {
      activity = { kind: "loaded", activity: { user_id: "coachee-1", last_active_at: None } };
      renderSummary();
      const sheet = await open();
      expect(sheet).not.toHaveAttribute("data-side");
      expect(within(sheet).getByRole("heading", { name: "Alex Chen" })).toBeInTheDocument();
      expect(within(sheet).getByText("alex@example.com")).toBeInTheDocument();
      expect(lastSeenRow(sheet)).toHaveTextContent("Not yet");
      expect(within(sheet).getByText("Local time").parentElement).toHaveTextContent("2:18 PM · Chicago");
    });

    it("closes on Escape and returns focus to the pill", async () => {
      renderSummary();
      await open();
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Alex Chen" })).toHaveFocus();
    });
  });
});
