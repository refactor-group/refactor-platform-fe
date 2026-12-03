import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { TodayBlock } from "@/components/ui/open-session/today-block";
import type { Liveness } from "@/components/ui/open-session/types";

const ZONE = "America/Chicago";
const at = (time: string) => DateTime.fromISO(`2026-08-25T${time}`, { zone: ZONE });

function entry(n: number, time: string, liveness: Liveness = "none") {
  return {
    session: { id: `s${n}`, start: at(time), title: `Session ${n}`, liveness },
    person: {
      userId: `u${n}`,
      firstName: `P${n}`,
      fullName: `Person ${n}`,
      initials: `P${n}`,
      email: `p${n}@example.com`,
    },
  };
}

const day = (live: Liveness = "none") => [
  entry(1, "10:00"),
  entry(2, "11:00", live),
  entry(3, "15:05"),
];

function renderAt(time: string, live: Liveness = "none") {
  const onSelect = vi.fn();
  render(<TodayBlock entries={day(live)} now={at(time)} onSelect={onSelect} />);
  return { onSelect, rows: screen.getAllByRole("button") };
}

describe("TodayBlock", () => {
  it("renders nothing without entries", () => {
    const { container } = render(<TodayBlock entries={[]} now={at("12:00")} onSelect={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("puts each start time on the left of its row", () => {
    const { rows } = renderAt("12:40");
    expect(rows).toHaveLength(3);
    expect(rows[2]).toHaveTextContent(/^3:05 PM/);
    expect(screen.queryByText(/Today ·/)).not.toBeInTheDocument();
  });

  it("marks now between the last done and the next session", () => {
    const { rows } = renderAt("12:40");
    const marker = screen.getByRole("separator", { name: "Now, 12:40 PM" });
    expect(rows[1].compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rows[2].compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("counts down to the next session only", () => {
    renderAt("12:40");
    expect(screen.getAllByText(/^in /)).toHaveLength(1);
    expect(screen.getByText("in 2 hr 25 min")).toBeInTheDocument();
  });

  it("fades done sessions", () => {
    const { rows } = renderAt("12:40");
    expect(rows[0].querySelector(".opacity-60")).not.toBeNull();
    expect(rows[2].querySelector(".opacity-60")).toBeNull();
  });

  it("lifts a live session onto the card, labels it and hides the marker", () => {
    const { rows } = renderAt("11:20", "live");
    expect(rows[1]).toHaveClass("bg-card");
    expect(screen.getByText("Live")).toHaveClass("text-brand");
    expect(rows[1].querySelector('[data-slot="timeline-node"]')).toHaveClass("animate-live-pulse");
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });

  it("selects the session on click", () => {
    const { rows, onSelect } = renderAt("12:40");
    fireEvent.click(rows[2]);
    expect(onSelect).toHaveBeenCalledWith("s3");
  });
});
