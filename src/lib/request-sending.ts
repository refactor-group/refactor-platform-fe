import { type Option, None, Some } from "@/types/option";

/** What can be sent about a request. */
export enum RequestAction {
  Create = "create",
  Withdraw = "withdraw",
  Accept = "accept",
  Decline = "decline",
}

export const REQUEST_NOTE_LIMIT = 500;
export const DECLINE_NOTE_LIMIT = 200;

/** What was typed in a note field; None when it's blank. */
export function typedNote(value: string): Option<string> {
  const text = value.trim();
  return text ? Some(text) : None;
}
