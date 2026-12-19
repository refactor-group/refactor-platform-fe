import { describe, it, expect, vi, afterEach } from "vitest";
import { createRef, useState, type RefObject } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  SearchButtonSize,
  SearchField,
  SearchFieldPlace,
  plainInput,
  plainRoot,
  type SearchFieldHandle,
} from "@/components/ui/search/search-field";
import { COLLAPSED, type SearchFieldState } from "@/lib/search-field-state";
import { None } from "@/types/option";

const mockMedia = ({ wide }: { wide: boolean }) => {
  window.matchMedia = vi.fn((query: string) => ({
    // Reduced motion, so collapses finish at once.
    matches: query.includes("prefers-reduced-motion") ? true : wide,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

interface HarnessProps {
  onBlurOutside: (closeResults: boolean) => void;
  queryDot: boolean;
  buttonSize: SearchButtonSize;
  handle: RefObject<SearchFieldHandle | null>;
}

function Harness({ onBlurOutside, queryDot, buttonSize, handle }: HarnessProps) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchFieldState>(COLLAPSED);
  return (
    <>
      <button type="button">Elsewhere</button>
      <SearchField
        ref={handle}
        query={query}
        onQueryChange={setQuery}
        state={state}
        onStateChange={setState}
        buttonLabel="Find a person"
        tooltip="Find a person by name"
        placeholder="Search members"
        place={SearchFieldPlace.Page}
        renderRoot={plainRoot}
        renderInput={plainInput}
        clearButtonKeyDown={None}
        onInputFocus={() => {}}
        onBlurOutside={onBlurOutside}
        queryDot={queryDot}
        buttonSize={buttonSize}
        className=""
      />
    </>
  );
}

function renderField({ queryDot = false, buttonSize = SearchButtonSize.Default } = {}) {
  const onBlurOutside = vi.fn();
  const handle = createRef<SearchFieldHandle>();
  render(<Harness onBlurOutside={onBlurOutside} queryDot={queryDot} buttonSize={buttonSize} handle={handle} />);
  return { onBlurOutside, handle };
}

const openButton = () => screen.getByRole("button", { name: "Find a person" });
const searchInput = () => screen.getByRole("searchbox", { name: "Search members" });
const fieldRoot = (el: Element) => el.closest('[class*="transition-[width]"]')!;

async function open() {
  await userEvent.click(openButton());
  return searchInput();
}

describe("SearchField", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("opens on the button and focuses the input", async () => {
    renderField();
    const input = await open();
    expect(input).toHaveFocus();
  });

  it("takes its accessible name and tooltip from props", async () => {
    renderField();
    await userEvent.tab();
    await userEvent.tab();
    expect(openButton()).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Find a person by name");
  });

  it("clears on Escape, then collapses with focus back on the button", async () => {
    renderField();
    const input = await open();
    await userEvent.type(input, "ada");

    await userEvent.keyboard("{Escape}");
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(openButton()).toHaveFocus();
  });

  it("collapses on blur with an empty query", async () => {
    const { onBlurOutside } = renderField();
    await open();

    await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(onBlurOutside).toHaveBeenCalledWith(true);
  });

  it("stays open on the inline pill when blurred with a query", async () => {
    mockMedia({ wide: true });
    const { onBlurOutside } = renderField();
    const input = await open();
    await userEvent.type(input, "ada");

    fireEvent.blur(input, { relatedTarget: null });
    expect(searchInput()).toHaveValue("ada");
    expect(onBlurOutside).toHaveBeenCalledWith(true);
  });

  it("keeps focus in the input after Clear", async () => {
    renderField();
    const input = await open();
    await userEvent.type(input, "ada");

    const clear = screen.getByRole("button", { name: "Clear search" });
    expect(fireEvent.mouseDown(clear)).toBe(false);
    await userEvent.click(clear);
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("focuses an open input through its handle", async () => {
    mockMedia({ wide: true });
    const { handle } = renderField();
    const input = await open();
    await userEvent.type(input, "ada");
    await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(input).not.toHaveFocus();

    handle.current!.focus();
    expect(input).toHaveFocus();
  });

  it("uses the page sizes", async () => {
    renderField();
    const root = fieldRoot(openButton());
    expect(root).not.toHaveClass("md:w-[280px]");

    const input = await open();
    expect(root).toHaveClass("md:w-[280px]", "md:min-w-[160px]", "md:shrink");
    expect(input).toHaveClass("h-11", "text-base", "md:h-9", "md:text-item");
    expect(input.closest('[class*="inset-0"]')).not.toHaveClass("px-4");
  });

  it("hides the native search cancel button beside its own clear button", async () => {
    renderField();
    const input = await open();
    expect(input).toHaveClass(
      "[&::-webkit-search-cancel-button]:appearance-none",
      "[&::-webkit-search-decoration]:appearance-none"
    );
  });

  it("gives the button a 44px tap target on phones", () => {
    renderField({ buttonSize: SearchButtonSize.Phone });
    expect(openButton()).toHaveClass("h-11", "w-11");
    expect(fieldRoot(openButton())).toHaveClass("w-11");
  });

  it("shows the query dot only while collapsed with a query", async () => {
    renderField({ queryDot: true });
    const dot = () => document.querySelector("[data-query-dot]");
    expect(dot()).toBeNull();

    const input = await open();
    await userEvent.type(input, "ada");
    expect(dot()).toBeNull();

    // Below md, blur collapses the overlay and keeps the query.
    fireEvent.blur(input, { relatedTarget: null });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(dot()).not.toBeNull();
    expect(dot()).toHaveClass("size-1.5", "bg-brand");
  });

  it("shows no dot when queryDot is off", async () => {
    renderField();
    const input = await open();
    await userEvent.type(input, "ada");
    fireEvent.blur(input, { relatedTarget: null });
    expect(document.querySelector("[data-query-dot]")).toBeNull();
  });
});
