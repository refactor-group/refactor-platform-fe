import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MembersPager } from "@/components/ui/members/list/members-pager";

const LETTERS = ["A–C", "D–H", "I–M", "N–R", "S–Z"];
const NUMBERS = Array.from({ length: 10 }, (_, i) => String(i + 1));

function renderPager(labels: string[], current: number) {
  const onPage = vi.fn();
  render(<MembersPager labels={labels} current={current} rangeLabel="51–100 of 240 people" onPage={onPage} />);
  return onPage;
}

const nav = () => screen.getByRole("navigation", { name: "Pages" });
const slotTexts = () => within(nav()).getAllByRole("listitem", { hidden: true }).map((item) => item.textContent);

describe("MembersPager", () => {
  it("shows the range politely", () => {
    renderPager(LETTERS, 1);
    expect(within(nav()).getByText("51–100 of 240 people")).toHaveAttribute("aria-live", "polite");
  });

  it("shows every page when there are seven or fewer, named by range", () => {
    renderPager(LETTERS, 1);
    expect(slotTexts()).toEqual(LETTERS);
    expect(screen.getByRole("button", { name: "Page A–C" })).toBeInTheDocument();
  });

  it("marks only the current page", () => {
    renderPager(LETTERS, 1);
    expect(screen.getByRole("button", { name: "Page D–H" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Page A–C" })).not.toHaveAttribute("aria-current");
  });

  it("collapses the middle of more than seven pages into hidden gaps", () => {
    renderPager(NUMBERS, 5);
    expect(slotTexts()).toEqual(["1", "…", "5", "6", "7", "…", "10"]);
    const gaps = within(nav()).getAllByText("…");
    gaps.forEach((gap) => expect(gap).toHaveAttribute("aria-hidden", "true"));
  });

  it("disables previous on the first page and next on the last", () => {
    renderPager(LETTERS, 0);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  });

  it("disables next on the last page", () => {
    renderPager(LETTERS, 4);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("asks for a page by slot and by arrow", async () => {
    const onPage = renderPager(LETTERS, 2);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Page N–R" }));
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPage.mock.calls).toEqual([[3], [1], [3]]);
  });

  it("names the current page and the count for phones", () => {
    renderPager(LETTERS, 1);
    expect(within(nav()).getByText("D–H · 2 of 5")).toBeInTheDocument();
  });

  it("hands focus to the other arrow when an arrow reaches the end", async () => {
    function Paged() {
      const [current, setCurrent] = useState(1);
      return <MembersPager labels={LETTERS} current={current} rangeLabel="range" onPage={setCurrent} />;
    }
    render(<Paged />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(screen.getByRole("button", { name: "Next page" })).toHaveFocus();
  });

  it("keeps focus on a page slot as the window moves", async () => {
    function Paged() {
      const [current, setCurrent] = useState(0);
      return <MembersPager labels={NUMBERS} current={current} rangeLabel="range" onPage={setCurrent} />;
    }
    render(<Paged />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Page 5" }));
    expect(screen.getByRole("button", { name: "Page 5" })).toHaveFocus();
    expect(slotTexts()).toEqual(["1", "…", "4", "5", "6", "…", "10"]);
  });
});
