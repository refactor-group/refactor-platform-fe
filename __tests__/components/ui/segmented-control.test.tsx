import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { SegmentSize, SegmentedControl } from "@/components/ui/segmented-control";

enum View {
  Relationship = "relationship",
  People = "people",
  Pending = "pending",
}

const options = [
  { value: View.Relationship, label: "By relationship" },
  { value: View.People, label: "All people" },
  { value: View.Pending, label: "Pending" },
] as const;

function Harness({ size, fullWidth }: { size: SegmentSize.Sm | SegmentSize.Lg; fullWidth: boolean }) {
  const [value, setValue] = useState(View.Relationship);
  return (
    <SegmentedControl
      label="View"
      options={options}
      value={value}
      onValueChange={setValue}
      size={size}
      fullWidth={fullWidth}
      className=""
    />
  );
}

const renderControl = (size: SegmentSize.Sm | SegmentSize.Lg = SegmentSize.Sm, fullWidth = false) =>
  render(<Harness size={size} fullWidth={fullWidth} />);
const radio = (name: string) => screen.getByRole("radio", { name });

describe("SegmentedControl", () => {
  it("is a labeled radiogroup with one radio per option", () => {
    renderControl();
    expect(screen.getByRole("radiogroup", { name: "View" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(radio("By relationship")).toHaveAttribute("aria-checked", "true");
    expect(radio("All people")).toHaveAttribute("aria-checked", "false");
  });

  it("selects on click", async () => {
    renderControl();
    await userEvent.setup().click(radio("All people"));
    expect(radio("All people")).toHaveAttribute("aria-checked", "true");
    expect(radio("By relationship")).toHaveAttribute("aria-checked", "false");
  });

  it("moves the selection with the arrow keys and wraps", async () => {
    const user = userEvent.setup();
    // Radix moves focus a tick after keydown and selects only while the key is still down.
    const press = async (key: string) => {
      await user.keyboard(`{${key}>}`);
      await act(() => new Promise((resolve) => setTimeout(resolve)));
      await user.keyboard(`{/${key}}`);
    };
    renderControl();
    radio("By relationship").focus();
    await press("ArrowLeft");
    expect(radio("Pending")).toHaveAttribute("aria-checked", "true");
    await press("ArrowRight");
    expect(radio("By relationship")).toHaveAttribute("aria-checked", "true");
    await press("ArrowRight");
    expect(radio("All people")).toHaveAttribute("aria-checked", "true");
  });

  it("sizes Sm segments at 32px", () => {
    renderControl(SegmentSize.Sm);
    expect(radio("All people")).toHaveClass("h-8", "px-3.5", "text-[13px]");
  });

  it("sizes Lg segments at 44px", () => {
    renderControl(SegmentSize.Lg);
    expect(radio("All people")).toHaveClass("h-11", "px-4", "text-[13px]");
  });

  it("stretches the track and segments when fullWidth", () => {
    renderControl(SegmentSize.Lg, true);
    expect(screen.getByRole("radiogroup")).toHaveClass("w-full");
    screen.getAllByRole("radio").forEach((r) => expect(r).toHaveClass("flex-1"));
  });

  it("keeps its natural width otherwise", () => {
    renderControl();
    expect(screen.getByRole("radiogroup")).not.toHaveClass("w-full");
    expect(radio("All people")).not.toHaveClass("flex-1");
  });
});
