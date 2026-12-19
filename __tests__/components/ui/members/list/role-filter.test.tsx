import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FilterTriggerSize } from "@/components/ui/filter-trigger";
import { RoleFilter } from "@/components/ui/members/list/role-filter";
import { RoleFilter as RoleChoice } from "@/lib/members-list/filter";

const COUNTS = { all: 7, admins: 2, members: 5 };

function renderFilter(role: RoleChoice) {
  const onRoleChange = vi.fn();
  render(<RoleFilter role={role} counts={COUNTS} onRoleChange={onRoleChange} size={FilterTriggerSize.Default} />);
  return { onRoleChange, trigger: screen.getByRole("button", { name: "Role" }) };
}

const dot = (button: HTMLElement) => button.querySelector("span.bg-brand");

describe("RoleFilter", () => {
  it("is labelled Role, with no dot while showing all roles", () => {
    const { trigger } = renderFilter(RoleChoice.All);
    expect(dot(trigger)).toBeNull();
  });

  it("shows the dot when a role is set", () => {
    expect(dot(renderFilter(RoleChoice.Admins).trigger)).not.toBeNull();
  });

  it("lists the choices under a Role label with their counts, the current one checked", async () => {
    const { trigger } = renderFilter(RoleChoice.Members);
    await userEvent.setup().click(trigger);
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent(/^Role/);
    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(["All roles7", "Admins2", "Members5"]);
    expect(screen.getByRole("menuitemradio", { name: /Members/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: /All roles/ })).toHaveAttribute("aria-checked", "false");
  });

  it("reports the chosen role", async () => {
    const user = userEvent.setup();
    const { trigger, onRoleChange } = renderFilter(RoleChoice.All);
    await user.click(trigger);
    await user.click(await screen.findByRole("menuitemradio", { name: /Admins/ }));
    expect(onRoleChange).toHaveBeenCalledWith(RoleChoice.Admins);
  });
});
