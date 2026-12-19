import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InvitePill } from "@/components/ui/members/list/invite-pill";

describe("InvitePill", () => {
  it("reads Invited on a neutral fill while pending", () => {
    render(<InvitePill invite="pending" className="" />);
    expect(screen.getByText("Invited")).toHaveClass("bg-fill", "text-ink-2");
  });

  it("reads Invitation expired on the warning pair once expired", () => {
    render(<InvitePill invite="expired" className="" />);
    expect(screen.getByText("Invitation expired")).toHaveClass("hidden", "md:inline");
    expect(screen.getByText("Invitation expired").parentElement).toHaveClass("bg-on-hold-fill", "text-on-hold-text");
  });

  it("shortens to Expired below md", () => {
    render(<InvitePill invite="expired" className="" />);
    expect(screen.getByText("Expired")).toHaveClass("md:hidden");
  });

  it("shows nothing once accepted", () => {
    const { container } = render(<InvitePill invite="active" className="" />);
    expect(container).toBeEmptyDOMElement();
  });
});
