import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemberActivityLine } from "@/components/ui/members/member-activity-line";
import { None, Some } from "@/types/option";

describe("MemberActivityLine", () => {
  it("says a pending member never logged in", () => {
    render(<MemberActivityLine summary={{ kind: "neverLoggedIn" }} />);
    expect(screen.getByText("Never logged in")).toBeInTheDocument();
  });

  it("says no activity yet when nothing was recorded", () => {
    const { container } = render(<MemberActivityLine summary={{ kind: "notSeen", lastLogin: None }} />);
    expect(container.textContent).toBe("No activity yet");
  });

  it("adds the last login to no activity yet", () => {
    render(<MemberActivityLine summary={{ kind: "notSeen", lastLogin: Some("3 hours ago") }} />);
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
    expect(screen.getByText("Last login 3 hours ago")).toBeInTheDocument();
  });

  it("shows active now with the last login", () => {
    render(<MemberActivityLine summary={{ kind: "activeNow", lastLogin: Some("2 days ago") }} />);
    expect(screen.getByText("Active now")).toBeInTheDocument();
    expect(screen.getByText("Last login 2 days ago")).toBeInTheDocument();
  });

  it("shows last active alone when no login was recorded", () => {
    const { container } = render(
      <MemberActivityLine summary={{ kind: "lastActive", when: "3 days ago", lastLogin: None }} />
    );
    expect(container.textContent).toBe("Last active 3 days ago");
  });
});
