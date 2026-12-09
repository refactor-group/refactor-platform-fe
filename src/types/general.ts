import { DateTime } from "ts-luxon";
import { type Option, Some, None } from "@/types/option";

// Re-export EntityApiError for backward compatibility
export {
  EntityApiError,
  PERMISSION_DENIED_MESSAGE,
  viewPermissionDeniedMessage,
  isForbiddenError,
  isNotFoundError,
} from "./entity-api-error";

// A type alias for each entity's Id field
export type Id = string;

/**
 * A frozen empty array that preserves reference identity across renders.
 * Use this instead of `[]` in hooks and memoized values to prevent
 * unnecessary re-renders caused by new-array-every-render instability.
 */
export const EMPTY_ARRAY: readonly never[] = Object.freeze([]);

/** A generic id + label pair for use in select/dropdown components */
export interface SelectOption {
  id: Id;
  label: string;
}


export enum ItemStatus {
  NotStarted = "NotStarted",
  InProgress = "InProgress",
  OnHold = "OnHold",
  Completed = "Completed",
  WontDo = "WontDo",
}

export function stringToActionStatus(statusString: string): ItemStatus {
  const status = statusString.trim();

  if (status == "InProgress") {
    return ItemStatus.InProgress;
  } else if (status == "OnHold") {
    return ItemStatus.OnHold;
  } else if (status == "Completed") {
    return ItemStatus.Completed;
  } else if (status == "WontDo") {
    return ItemStatus.WontDo;
  } else {
    return ItemStatus.NotStarted;
  }
}

export function actionStatusToString(status: ItemStatus): string {
  switch (status) {
    case ItemStatus.NotStarted:
      return "Not Started";
    case ItemStatus.InProgress:
      return "In Progress";
    case ItemStatus.OnHold:
      return "On Hold";
    case ItemStatus.Completed:
      return "Completed";
    case ItemStatus.WontDo:
      return "Won't Do";
    default: {
      const _exhaustive: never = status;
      throw new Error(`Unhandled status: ${_exhaustive}`);
    }
  }
}

// Type-safe transformation function with runtime validation that ensures
// that raw ISO date time stamps are transformed into valid ts-luxon DateTime
// instances.
export const transformEntityDates = (data: any): any => {
  // Return early for non-objects
  if (typeof data !== "object" || data === null) return data;

  // Create a new object with transformed dates
  const transformed: Record<string, any> = { ...data };

  // Helper function for safe date conversion
  const convertDate = (field: string) => {
    if (typeof transformed[field] === "string") {
      const dt = DateTime.fromISO(transformed[field]);
      transformed[field] = dt.isValid ? dt : transformed[field];
    }
  };

  // Convert known date + time fields
  convertDate("created_at");
  convertDate("updated_at");
  convertDate("due_by");
  convertDate("status_changed_at");
  convertDate("completed_at");

  return transformed;
};

/** A viewer's own marker (last viewed, last reviewed): an RFC3339 string, or None for null, missing or invalid. */
export function parseViewerMarker(raw: unknown): Option<DateTime> {
  if (typeof raw !== "string") return None;
  const at = DateTime.fromISO(raw, { setZone: true });
  return at.isValid ? Some(at) : None;
}

/** "1 session", "3 sessions": a count with its noun, made plural by adding "s". */
export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
