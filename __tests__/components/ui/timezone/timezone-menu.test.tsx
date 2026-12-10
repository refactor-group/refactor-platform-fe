import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TimezoneMenu } from "@/components/ui/timezone/timezone-menu";
import { TimezoneChoice, type TimezoneMenuModel } from "@/lib/timezone-menu";

const PROFILE_DETAIL = "Your time zone · 10:36 AM now";
const BROWSER_DETAIL = "Where you are now · 4:36 PM. This device only, until you are back";

const MODEL: TimezoneMenuModel = {
  heading: "Show times in",
  choices: [
    { choice: TimezoneChoice.Profile, title: "Chicago time", detail: PROFILE_DETAIL, selected: true },
    { choice: TimezoneChoice.Browser, title: "Lisbon time", detail: BROWSER_DETAIL, selected: false },
  ],
  link: {
    title: "Change my time zone to Lisbon",
    detail: "For a more permanent move. Also changes the times in your emails and reminders",
    href: "/members/u1/profile?focus=timezone",
  },
};

function renderMenu(desktop: boolean) {
  const onChoose = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <TimezoneMenu
      model={MODEL}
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

describe("TimezoneMenu on phone", () => {
  it("groups the rows in a radiogroup named for the heading", () => {
    renderMenu(false);
    const group = screen.getByRole("radiogroup", { name: "Show times in" });
    expect(within(group).getAllByRole("radio")).toHaveLength(2);
  });
});
