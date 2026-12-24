import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { InfoButton, InfoButtonSize } from "@/components/ui/info-button";

describe("InfoButton", () => {
  it("is named for what it explains and shows the title and text on click", () => {
    render(<InfoButton title="Time zone" info="Yours unless you choose another." size={InfoButtonSize.Label} />);
    expect(screen.queryByText("Yours unless you choose another.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Time zone" }));
    expect(screen.getByText("Yours unless you choose another.")).toBeInTheDocument();
    expect(screen.getAllByText("Time zone")[0]).toHaveClass("font-medium");
  });

  it.each([
    [InfoButtonSize.Label, "h-8"],
    [InfoButtonSize.Card, "h-10"],
  ])("sizes the %s button", (size, height) => {
    render(<InfoButton title="Coach" info="Runs the sessions." size={size} />);
    expect(screen.getByRole("button", { name: "About Coach" })).toHaveClass(height);
  });

  it("renders children below the text once open", () => {
    render(
      <InfoButton title="Session time" info="Tuesday, 2:30 PM." size={InfoButtonSize.Label}>
        <button type="button">Chicago time</button>
      </InfoButton>
    );
    expect(screen.queryByRole("button", { name: "Chicago time" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Session time" }));
    const text = screen.getByText("Tuesday, 2:30 PM.");
    const child = screen.getByRole("button", { name: "Chicago time" });
    expect(text.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(child.parentElement).toHaveClass("mt-3");
  });

  it("keeps the default width without a content class and merges one when given", () => {
    const { unmount } = render(<InfoButton title="Coach" info="Runs the sessions." size={InfoButtonSize.Label} />);
    fireEvent.click(screen.getByRole("button", { name: "About Coach" }));
    expect(screen.getByRole("dialog")).toHaveClass("w-64");
    unmount();
    render(<InfoButton title="Coach" info="Runs the sessions." size={InfoButtonSize.Label} contentClassName="w-72" />);
    fireEvent.click(screen.getByRole("button", { name: "About Coach" }));
    expect(screen.getByRole("dialog")).toHaveClass("w-72");
    expect(screen.getByRole("dialog")).not.toHaveClass("w-64");
  });
});
