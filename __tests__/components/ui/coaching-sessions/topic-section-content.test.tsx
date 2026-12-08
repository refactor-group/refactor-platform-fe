// FROZEN ACCEPTANCE TEST (overseer-handoff-workflow).
// Pins the Phase 3a contract for the Topics section: the presentational
// <TopicSectionContent> — list render, empty state, inline add, click-to-edit,
// and the load-bearing permission rule **delete: your own topic, or ANY topic
// when you're the coach** (`canDeleteAny`). Reorder
// (Phase 3b) and provenance/"new" dot (Phase 5) are
// NOT part of this phase. Data wiring (Phase 1 hooks -> props, panel-switcher
// integration) lives in the data-connected section + panel host and is covered
// by a separate non-frozen test.
//
// Read-only (chmod 0444), on the freeze list: an IMPLEMENTER must NOT edit it.
// Only the overseer may unlock it for a genuine spec/harness error.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ResultAsync, errAsync, okAsync } from "neverthrow";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import type { CoachingSessionTopic } from "@/types/coaching-session-topic";
import { TopicSectionContent } from "@/components/ui/coaching-sessions/topic-section-content";

const topic = (over: Partial<CoachingSessionTopic>): CoachingSessionTopic => ({
  ...defaultCoachingSessionTopic(),
  ...over,
});

const noop = () => {};

describe("TopicSectionContent — list + empty", () => {
  it("renders each topic body", () => {
    render(
      <TopicSectionContent
        topics={[
          topic({ id: "t1", user_id: "me", body: "Talk about the reorg" }),
          topic({ id: "t2", user_id: "them", body: "Discuss the promotion path" }),
        ]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={noop}
      />
    );
    expect(screen.getByText("Talk about the reorg")).toBeInTheDocument();
    expect(screen.getByText("Discuss the promotion path")).toBeInTheDocument();
  });

  it("shows an empty state when there are no topics", () => {
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={noop}
      />
    );
    expect(screen.getByText(/no topics/i)).toBeInTheDocument();
  });
});

describe("TopicSectionContent — inline add", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a trimmed topic from the add input on Enter", () => {
    const onCreate = vi.fn();
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={onCreate}
        onEdit={noop}
        onDelete={noop}
      />
    );
    const input = screen.getByPlaceholderText(/add a topic/i);
    fireEvent.change(input, { target: { value: "  Prep for the review  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith("Prep for the review");
  });

  it("does not create an empty/whitespace topic", () => {
    const onCreate = vi.fn();
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={onCreate}
        onEdit={noop}
        onDelete={noop}
      />
    );
    const input = screen.getByPlaceholderText(/add a topic/i);
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("disables the add input + button and ignores Enter when addDisabled", () => {
    const onCreate = vi.fn();
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={onCreate}
        onEdit={noop}
        onDelete={noop}
        addDisabled
      />
    );
    const input = screen.getByPlaceholderText(/add a topic/i);
    expect(input).toBeDisabled();
    expect(screen.getByRole("button", { name: /add topic/i })).toBeDisabled();
    fireEvent.change(input, { target: { value: "Should not submit" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCreate).not.toHaveBeenCalled();
  });
});

describe("TopicSectionContent — click to edit", () => {
  beforeEach(() => vi.clearAllMocks());

  it("commits an edited body via onEdit", () => {
    const onEdit = vi.fn();
    render(
      <TopicSectionContent
        topics={[topic({ id: "t1", user_id: "me", body: "Original body" })]}
        viewerId="me"
        onCreate={noop}
        onEdit={onEdit}
        onDelete={noop}
      />
    );
    fireEvent.click(screen.getByText("Original body"));
    const input = screen.getByRole("textbox", { name: /edit topic/i });
    fireEvent.change(input, { target: { value: "Edited body" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onEdit).toHaveBeenCalledWith("t1", "Edited body");
  });
});

describe("TopicSectionContent — delete: own topic, or any topic for a coach", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows a delete affordance on the viewer's own topic and fires onDelete", () => {
    const onDelete = vi.fn();
    render(
      <TopicSectionContent
        topics={[topic({ id: "t1", user_id: "me", body: "My topic" })]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={onDelete}
      />
    );
    const del = screen.getByRole("button", { name: /delete topic/i });
    fireEvent.click(del);
    expect(onDelete).toHaveBeenCalledWith("t1");
  });

  it("does NOT render a delete affordance on another author's topic (non-coach viewer)", () => {
    render(
      <TopicSectionContent
        topics={[topic({ id: "t2", user_id: "them", body: "Their topic" })]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={vi.fn()}
      />
    );
    expect(
      screen.queryByRole("button", { name: /delete topic/i })
    ).not.toBeInTheDocument();
  });

  it("renders a delete affordance on another author's topic when the viewer is the coach (canDeleteAny) and fires onDelete", () => {
    const onDelete = vi.fn();
    render(
      <TopicSectionContent
        topics={[topic({ id: "t2", user_id: "them", body: "Their topic" })]}
        viewerId="me"
        canDeleteAny
        onCreate={noop}
        onEdit={noop}
        onDelete={onDelete}
      />
    );
    const del = screen.getByRole("button", { name: /delete topic/i });
    fireEvent.click(del);
    expect(onDelete).toHaveBeenCalledWith("t2");
  });
});

describe("TopicSectionContent — opt-in props", () => {
  beforeEach(() => vi.clearAllMocks());

  const statusButton = () =>
    screen.queryByRole("button", { name: /mark as discussed/i });

  it("hides the status controls but keeps delete when lifecycle is false", () => {
    render(
      <TopicSectionContent
        topics={[topic({ id: "t1", user_id: "me", body: "My topic" })]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
        lifecycle={false}
      />
    );
    expect(statusButton()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete topic/i })).toBeInTheDocument();
  });

  it("shows the status controls by default", () => {
    render(
      <TopicSectionContent
        topics={[topic({ id: "t1", user_id: "me", body: "My topic" })]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
      />
    );
    expect(statusButton()).toBeInTheDocument();
  });

  it("renders custom empty text, and the old copy by default", () => {
    const { rerender } = render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
        emptyText="No topics yet. Add what you want to cover with Priya."
      />
    );
    expect(
      screen.getByText("No topics yet. Add what you want to cover with Priya.")
    ).toBeInTheDocument();
    rerender(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
      />
    );
    expect(
      screen.getByText("No topics yet. Add what you'd like to focus on this session.")
    ).toBeInTheDocument();
  });

  it("controls the add field with draft and creates the trimmed value on Enter", () => {
    const onChange = vi.fn();
    const onCreate = vi.fn();
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={onCreate}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
        draft={{ value: "  Owned text  ", onChange }}
      />
    );
    const input = screen.getByPlaceholderText(/add a topic/i);
    expect(input).toHaveValue("  Owned text  ");
    fireEvent.change(input, { target: { value: "Typed" } });
    expect(onChange).toHaveBeenCalledWith("Typed");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCreate).toHaveBeenCalledWith("Owned text");
  });

  it("clears a controlled draft when onCreate resolves Ok", async () => {
    const onChange = vi.fn();
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={() => okAsync(undefined)}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
        draft={{ value: "New topic", onChange }}
      />
    );
    fireEvent.keyDown(screen.getByPlaceholderText(/add a topic/i), { key: "Enter" });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(""));
  });

  it("clears the internal field when onCreate resolves Ok", async () => {
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={() => okAsync(undefined)}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
      />
    );
    const input = screen.getByPlaceholderText(/add a topic/i);
    fireEvent.change(input, { target: { value: "New topic" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("keeps the text when onCreate resolves Err", async () => {
    const onChange = vi.fn();
    const onCreate = vi.fn(() => errAsync(new Error("nope")));
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={onCreate}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
        draft={{ value: "New topic", onChange }}
      />
    );
    const button = screen.getByRole("button", { name: /add topic/i });
    fireEvent.keyDown(screen.getByPlaceholderText(/add a topic/i), { key: "Enter" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the internal text when onCreate resolves Err", async () => {
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={() => errAsync(new Error("nope"))}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
      />
    );
    const input = screen.getByPlaceholderText(/add a topic/i);
    const button = screen.getByRole("button", { name: /add topic/i });
    fireEvent.change(input, { target: { value: "New topic" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(input).toHaveValue("New topic");
  });

  it("disables the add button while the create is pending", async () => {
    let resolve: () => void = noop;
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    const onCreate = vi.fn(() => ResultAsync.fromSafePromise(pending));
    render(
      <TopicSectionContent
        topics={[]}
        viewerId="me"
        onCreate={onCreate}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
      />
    );
    const input = screen.getByPlaceholderText(/add a topic/i);
    const button = screen.getByRole("button", { name: /add topic/i });
    fireEvent.change(input, { target: { value: "New topic" } });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCreate).toHaveBeenCalledTimes(1);
    resolve();
    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("appends rowClassName to every topic row", () => {
    render(
      <TopicSectionContent
        topics={[
          topic({ id: "t1", user_id: "me", body: "First" }),
          topic({ id: "t2", user_id: "them", body: "Second" }),
        ]}
        viewerId="me"
        onCreate={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
        rowClassName="min-h-12"
      />
    );
    for (const body of ["First", "Second"]) {
      expect(screen.getByText(body).closest(".group\\/topic")).toHaveClass("min-h-12");
    }
  });
});
