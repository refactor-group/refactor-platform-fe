import { DateTime } from "ts-luxon";
import { Id } from "@/types/general";

// This must always reflect the Rust struct on the backend
// entity::agreements::Model
export interface Agreement {
  id: Id;
  coaching_session_id: Id;
  body?: string;
  user_id: Id;
  created_at: DateTime;
  updated_at: DateTime;
}

// Type-safe transformation function with runtime validation that ensures
// that raw ISO date time stamps are transformed into valid ts-luxon DateTime
// instances.
export const transformAgreement = (data: any): any => {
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

  return transformed;
};

export function defaultAgreement(): Agreement {
  const now = DateTime.now();
  return {
    id: "",
    coaching_session_id: "",
    body: "",
    user_id: "",
    created_at: now,
    updated_at: now,
  };
}
