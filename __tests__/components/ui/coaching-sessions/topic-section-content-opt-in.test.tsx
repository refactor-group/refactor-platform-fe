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

  it("leaves a controlled draft to its owner when onCreate resolves Ok", async () => {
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
    const button = screen.getByRole("button", { name: /add topic/i });
    fireEvent.keyDown(screen.getByPlaceholderText(/add a topic/i), { key: "Enter" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(onChange).not.toHaveBeenCalled();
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
