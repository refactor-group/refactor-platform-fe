import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TimezoneMenu } from "@/components/ui/timezone/timezone-menu";
import { TimezoneChoice, type TimezoneMenuModel } from "@/lib/timezone-menu";

const PROFILE_DETAIL = "Your time zone · 10:36 AM now";
const BROWSER_DETAIL = "Where you are now · 4:36 PM. This device only, until you are back on Chicago time";

const MODEL: TimezoneMenuModel = {
  heading: "Show times in",
  selected: TimezoneChoice.Profile,
  choices: [
    { choice: TimezoneChoice.Profile, title: "Chicago time", detail: PROFILE_DETAIL, selected: true },
    { choice: TimezoneChoice.Browser, title: "Lisbon time", detail: BROWSER_DETAIL, selected: false },
  ],
  link: {
    title: "Change my time zone to Lisbon",
    detail: "For a more permanent move. Also changes the times in your emails and reminders",
    href: "/members/u1/profile",
  },
};

const BROWSER_SELECTED: TimezoneMenuModel = {
  ...MODEL,
  selected: TimezoneChoice.Browser,
  choices: MODEL.choices.map((row) => ({ ...row, selected: row.choice === TimezoneChoice.Browser })),
};

function ClosedMenu({ desktop }: { desktop: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <TimezoneMenu
      model={MODEL}
      open={open}
      onOpenChange={setOpen}
      onChoose={() => {}}
      desktop={desktop}
      trigger={<button type="button">Zone</button>}
    />
  );
}

function renderMenu(desktop: boolean, model: TimezoneMenuModel = MODEL) {
  const onChoose = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <TimezoneMenu
      model={model}
      open
      onOpenChange={onOpenChange}
      onChoose={onChoose}
      desktop={desktop}
      trigger={<button type="button">Zone</button>}
    />
  );
  return { onChoose, onOpenChange, user: userEvent.setup() };
}

describe.each([
  { name: "desktop", desktop: true, surface: "menu", rowRole: "menuitemradio" },
  { name: "phone", desktop: false, surface: "dialog", rowRole: "radio" },
])("TimezoneMenu on $name", ({ desktop, surface, rowRole }) => {
  const menu = () => within(screen.getByRole(surface));
  const row = (title: string) => menu().getByRole(rowRole, { name: new RegExp(`^${title}`) });

  it("opens with the heading and both titles and details visible", () => {
    renderMenu(desktop);
    expect(menu().getByText("Show times in")).toBeVisible();
    expect(menu().getByText("Chicago time")).toBeVisible();
    expect(menu().getByText(PROFILE_DETAIL)).toBeVisible();
    expect(menu().getByText("Lisbon time")).toBeVisible();
    expect(menu().getByText(BROWSER_DETAIL)).toBeVisible();
  });

  it("checks the selected choice and not the other", () => {
    renderMenu(desktop);
    expect(row("Chicago time")).toHaveAttribute("aria-checked", "true");
    expect(row("Lisbon time")).toHaveAttribute("aria-checked", "false");
  });

  it("chooses the browser's zone and closes", async () => {
    const { onChoose, onOpenChange, user } = renderMenu(desktop);
    await user.click(row("Lisbon time"));
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith(TimezoneChoice.Browser);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("links to the profile's time zone", () => {
    renderMenu(desktop);
    const link = menu().getByRole(desktop ? "menuitem" : "link", { name: /^Change my time zone to Lisbon/ });
    expect(link).toHaveAttribute("href", MODEL.link.href);
  });
});

describe("TimezoneMenu on desktop", () => {
  it("marks its trigger as opening a menu", () => {
    render(<ClosedMenu desktop />);
    expect(screen.getByRole("button", { name: "Zone" })).toHaveAttribute("aria-haspopup", "menu");
  });

  it("names its radio group for the heading", () => {
    renderMenu(true);
    const group = screen.getByRole("group", { name: "Show times in" });
    expect(within(group).getAllByRole("menuitemradio")).toHaveLength(2);
  });

  it("moves between the rows with the arrow keys and chooses with Enter", async () => {
    const { onChoose, onOpenChange, user } = renderMenu(true);
    const rows = screen.getAllByRole("menuitemradio");
    await user.keyboard("{ArrowDown}");
    expect(rows[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(rows[1]).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith(TimezoneChoice.Browser);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("TimezoneMenu's profile link on desktop", () => {
  it("leaves focus to the profile page instead of the trigger", async () => {
    const user = userEvent.setup();
    render(<ClosedMenu desktop />);
    const trigger = screen.getByRole("button", { name: "Zone" });
    await user.click(trigger);
    // jsdom can't navigate; the link's own click is not under test.
    window.addEventListener("click", (event) => event.preventDefault(), { once: true });
    await user.click(await screen.findByRole("menuitem", { name: /^Change my time zone to Lisbon/ }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).not.toHaveFocus();
  });
});

describe("TimezoneMenu on phone", () => {
  it("marks its trigger as opening a dialog and tracks the sheet", async () => {
    const user = userEvent.setup();
    render(<ClosedMenu desktop={false} />);
    const trigger = screen.getByRole("button", { name: "Zone" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("gives focus back to its trigger on Escape and on a choice", async () => {
    const user = userEvent.setup();
    render(<ClosedMenu desktop={false} />);
    const trigger = screen.getByRole("button", { name: "Zone" });
    await user.click(trigger);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    await user.click(await screen.findByRole("radio", { name: /^Lisbon time/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("gives the radiogroup one tab stop, on the selected row", async () => {
    const { user } = renderMenu(false, BROWSER_SELECTED);
    const visited = new Set<Element | null>();
    for (let i = 0; i < 4; i++) {
      await user.tab();
      visited.add(document.activeElement);
    }
    expect(visited).toContain(screen.getByRole("radio", { name: /^Lisbon time/ }));
    expect(visited).not.toContain(screen.getByRole("radio", { name: /^Chicago time/ }));
  });

  it("moves focus with the arrow keys without choosing, then chooses with Enter", async () => {
    const { onChoose, onOpenChange, user } = renderMenu(false);
    const chicago = screen.getByRole("radio", { name: /^Chicago time/ });
    const lisbon = screen.getByRole("radio", { name: /^Lisbon time/ });
    chicago.focus();
    await user.keyboard("{ArrowDown}");
    expect(lisbon).toHaveFocus();
    expect(onChoose).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard("{ArrowDown}");
    expect(chicago).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(lisbon).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith(TimezoneChoice.Browser);
  });
});
