import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/sonner";
import { TimezonePrompt } from "@/components/ui/timezone/timezone-prompt";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { toast } from "@/lib/toast";
import { Some } from "@/types/option";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

const h = vi.hoisted(() => ({
  desktop: true,
  display: {} as TimezoneDisplayContextValue,
}));

vi.mock("@/lib/hooks/use-timezone-display", () => ({
  useTimezoneDisplay: () => h.display,
}));
vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: () => Some(h.desktop),
}));

const DESKTOP_MESSAGE = "You seem to be on Lisbon time · Showing Chicago time";
const PHONE_MESSAGE = "You seem to be on Lisbon time";

const app = () => (
  <>
    <Toaster />
    <TimezonePrompt />
  </>
);

function renderPrompt(path = "/dashboard") {
  vi.mocked(usePathname).mockReturnValue(path);
  h.display = mockTimezoneDisplay();
  return render(app());
}

const findPrompt = (message = DESKTOP_MESSAGE) => screen.findByText(message);
const button = (name: string) => screen.getByRole("button", { name });

// Sonner adds a toast on a timer, so absence is only known after one.
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve)));

describe("TimezonePrompt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.desktop = true;
    // Sonner reads the color scheme; jsdom has no matchMedia.
    window.matchMedia = vi.fn((media: string) => ({
      matches: false,
      media,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    act(() => toast.dismiss());
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("shows the desktop message with the globe, Switch and Keep", async () => {
    renderPrompt();
    const pill = (await findPrompt()).closest<HTMLElement>("[data-kind]")!;
    expect(pill).toHaveAttribute("data-kind", "neutral");
    expect(pill.querySelector(".lucide-globe")).not.toBeNull();
    expect(within(pill).getByRole("button", { name: "Switch" })).toBeVisible();
    expect(within(pill).getByRole("button", { name: "Keep" })).toBeVisible();
  });

  it("drops the second fact below modal", async () => {
    h.desktop = false;
    renderPrompt();
    expect(await findPrompt(PHONE_MESSAGE)).toBeVisible();
  });

  it("switches through showBrowserZone", async () => {
    renderPrompt();
    await findPrompt();
    fireEvent.click(button("Switch"));
    expect(h.display.showBrowserZone).toHaveBeenCalledTimes(1);
  });

  it("records the pair on Keep and on Escape", async () => {
    const { unmount } = renderPrompt();
    await findPrompt();
    fireEvent.click(button("Keep"));
    expect(h.display.markAnswered).toHaveBeenCalled();
    unmount();

    renderPrompt();
    await findPrompt();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(h.display.markAnswered).toHaveBeenCalled();
  });

  it.each(["/", "/forgot-password", "/reset-password/token-1", "/setup/token-1"])("is not shown on %s", async (path) => {
    renderPrompt(path);
    await settle();
    expect(screen.queryByText(DESKTOP_MESSAGE)).toBeNull();
  });

  it("waits until an error toast is closed", async () => {
    toast.error("Could not save", { id: "save-error" });
    renderPrompt();
    await screen.findByText("Could not save");
    await settle();
    expect(screen.queryByText(DESKTOP_MESSAGE)).toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(await findPrompt()).toBeVisible();
  });

  it("goes away without recording when the pair is answered elsewhere", async () => {
    const { rerender } = renderPrompt();
    await findPrompt();
    h.display = { ...h.display, answered: ["America/Chicago|Europe/Lisbon"] };
    rerender(app());
    await waitFor(() => expect(screen.queryByText(DESKTOP_MESSAGE)).toBeNull());
    expect(h.display.markAnswered).not.toHaveBeenCalled();
  });
});
