import { DateTime } from "ts-luxon";
import { type Option, Some, None } from "@/types/option";

/** An RFC 3339 instant exactly as the server sent it, microseconds intact. */
export type WireInstant = string & { readonly __brand: "WireInstant" };

const RFC3339 = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/;

function epochMicros(instant: WireInstant): number {
  const [, seconds, fraction = "", zone] = RFC3339.exec(instant) ?? [];
  const wholeSeconds = DateTime.fromISO(`${seconds}${zone}`).toMillis();
  return wholeSeconds * 1000 + Number(fraction.padEnd(6, "0").slice(0, 6));
}

export function parseWireInstant(raw: unknown): Option<WireInstant> {
  if (typeof raw !== "string" || !RFC3339.test(raw)) return None;
  return DateTime.fromISO(raw).isValid ? Some(raw as WireInstant) : None;
}

/** A millisecond-precision instant for values that never came from the server. */
export function wireInstantOf(at: DateTime): WireInstant {
  return at.toUTC().toISO() as WireInstant;
}

/** Negative, zero or positive as `a` is before, at or after `b`, to the microsecond. */
export function compareWireInstants(a: WireInstant, b: WireInstant): number {
  return epochMicros(a) - epochMicros(b);
}
