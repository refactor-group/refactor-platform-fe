import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FilterTrigger, FilterTriggerSize } from "@/components/ui/filter-trigger";

const dot = (button: HTMLElement) => button.querySelector("span.bg-brand");

describe("FilterTrigger", () => {
  it("is named by its label", () => {
    render(<FilterTrigger label="All roles" active={false} size={FilterTriggerSize.Default} />);
    expect(screen.getByRole("button", { name: "All roles" })).toBeInTheDocument();
  });

  it("shows the dot only when active", () => {
    const { rerender } = render(<FilterTrigger label="Coaches" active={false} size={FilterTriggerSize.Default} />);
    expect(dot(screen.getByRole("button"))).toBeNull();
    rerender(<FilterTrigger label="Coaches" active size={FilterTriggerSize.Default} />);
    expect(dot(screen.getByRole("button"))).not.toBeNull();
  });

  it("forwards its ref to the button", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<FilterTrigger ref={ref} label="All roles" active={false} size={FilterTriggerSize.Default} />);
    expect(ref.current).toBe(screen.getByRole("button"));
  });

  it("opens a menu as DropdownMenuTrigger asChild", async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <FilterTrigger label="All roles" active={false} size={FilterTriggerSize.Default} />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Coaches</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "All roles" }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Coaches" })).toBeInTheDocument();
  });

  it("is a 44px icon with no chevron at Phone size", () => {
    render(<FilterTrigger label="All roles" active size={FilterTriggerSize.Phone} />);
    const button = screen.getByRole("button", { name: "All roles" });
    expect(button).toHaveClass("h-11", "w-11");
    expect(button.querySelectorAll("svg")).toHaveLength(1);
    expect(screen.getByText("All roles")).not.toHaveClass("lg:not-sr-only");
    expect(dot(button)).not.toHaveClass("lg:hidden");
  });

  it("shows the chevron at Default size", () => {
    render(<FilterTrigger label="All roles" active={false} size={FilterTriggerSize.Default} />);
    expect(screen.getByRole("button").querySelectorAll("svg")).toHaveLength(2);
  });
});
