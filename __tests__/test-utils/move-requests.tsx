import type { ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { HttpResponse } from "msw";
import { SWRConfig } from "swr";
import { useSessionHeaderMenuRef } from "@/lib/contexts/session-header-menu-context";

export const SESSION_URL = "http://localhost:4000/coaching_sessions/session-1";

/** Who holds each seat, for `createMockRelationship`. */
export const NAMES = {
  coach: { first_name: "Jim", last_name: "Hodapp" },
  coachee: { first_name: "James", last_name: "Lee" },
};

/** Answers with a refusal, as the backend writes one. */
export const refuse =
  (status: number, reason: string, details = {}) =>
  () =>
    HttpResponse.json({ details: { reason, ...details } }, { status });

export function FreshCache({ children }: { children: ReactNode }) {
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{children}</SWRConfig>
  );
}

/** Stands in for the session header's ⋯. */
export function MoreButton() {
  return <button ref={useSessionHeaderMenuRef()}>More</button>;
}

// The request dialog's fields.
export const pickDay = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) }));
export const pickTime = (value: string) =>
  fireEvent.change(screen.getByLabelText("Start time"), { target: { value } });
export const noteField = () => screen.getByLabelText("Note (optional)");
export const typeNote = (value: string) => fireEvent.change(noteField(), { target: { value } });
export const sendButton = () => screen.queryByRole("button", { name: "Send request" });
export const clickSend = () => fireEvent.click(sendButton()!);
