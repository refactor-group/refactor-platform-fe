import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { YourTasksPrepareStep } from "@/components/ui/dashboard/your-tasks-prepare-step";
import { type CoachingSessionTopic, defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { OTHER, SESSION, VIEWER, clickLink, local, topicEdits } from "./your-tasks-dialog-fixtures";

const h = vi.hoisted(() => ({
  list: { topics: [] as unknown[], isLoading: false, isError: undefined as unknown, refresh: vi.fn() },
  listArgs: [] as unknown[],
}));

vi.mock("@/lib/api/coaching-session-topics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/coaching-session-topics")>()),
  useCoachingSessionTopicList: (id: unknown) => {
    h.listArgs.push(id);
    return h.list;
  },
}));

const topic = (id: string, body: string, userId = OTHER): CoachingSessionTopic => ({
  ...defaultCoachingSessionTopic(),
  id,
  coaching_session_id: "s1",
  user_id: userId,
  body,
  created_at: local("2026-08-17T09:00:00"),
  updated_at: local("2026-08-17T09:00:00"),
});

function renderStep() {
  const onClose = vi.fn();
  const view = render(
    <YourTasksPrepareStep
      session={SESSION}
      draft={{ value: "", onChange: vi.fn() }}
      edits={topicEdits()}
      viewerId={VIEWER}
      onClose={onClose}
    />
  );
  return { onClose, container: view.container };
}

describe("YourTasksPrepareStep", () => {
  beforeEach(() => {
    h.list = { topics: [], isLoading: false, isError: undefined, refresh: vi.fn() };
    h.listArgs = [];
  });

  it("lists the session's topics without lifecycle or insert controls", () => {
    h.list.topics = [topic("t1", "How the reorg lands"), topic("t2", "Delegating", VIEWER)];
    renderStep();
    expect(h.listArgs.at(-1)).toBe("s1");
    expect(screen.getByText("How the reorg lands")).toBeInTheDocument();
    expect(screen.getByText("Delegating")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as discussed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /defer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Insert into notes" })).not.toBeInTheDocument();
  });

  it("makes topic rows at least 48px on phones", () => {
    h.list.topics = [topic("t1", "How the reorg lands")];
    renderStep();
    const row = screen.getByText("How the reorg lands").closest(".rounded-xl");
    expect(row).toHaveClass("min-h-12", "sm:min-h-0");
  });

  it("invites topics for the other person when there are none", () => {
    renderStep();
    expect(screen.getByText("No topics yet. Add what you want to cover with Priya.")).toBeInTheDocument();
  });

  it("shows three quiet placeholder rows while loading", () => {
    h.list.isLoading = true;
    const { container } = renderStep();
    expect(screen.getAllByTestId("topic-row-placeholder")).toHaveLength(3);
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });

  it("shows a CardError that retries the list", () => {
    h.list.isError = new Error("boom");
    renderStep();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the topics");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.list.refresh).toHaveBeenCalledTimes(1);
  });

  it("links to the session and closes the dialog on click", () => {
    const { onClose } = renderStep();
    const link = screen.getByRole("link", { name: "Open session" });
    expect(link).toHaveAttribute("href", "/coaching-sessions/s1");
    clickLink(link);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
