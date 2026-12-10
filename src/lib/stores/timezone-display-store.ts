import { create } from "zustand";
import { createJSONStorage, devtools, persist } from "zustand/middleware";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export const TIMEZONE_DISPLAY_STORAGE_KEY = "timezone-display";

// null only here, at the storage edge; readers get Option<string>.
interface UserRecord {
  override: string | null;
  answered: string[];
}

type ByUser = Record<string, UserRecord>;

interface TimezoneDisplayStoreState {
  byUser: ByUser;
}

interface TimezoneDisplayStoreActions {
  overrideFor: (userId: Id) => Option<string>;
  answeredFor: (userId: Id) => readonly string[];
  setOverride: (userId: Id, zone: string) => void;
  clearOverride: (userId: Id) => void;
  markAnswered: (userId: Id, pair: string) => void;
}

export type TimezoneDisplayStore = TimezoneDisplayStoreState & TimezoneDisplayStoreActions;

const NO_RECORD: UserRecord = { override: null, answered: [] };

const recordIn = (byUser: ByUser, userId: Id): UserRecord =>
  Object.hasOwn(byUser, userId) ? byUser[userId] : NO_RECORD;

export function overrideIn(byUser: ByUser, userId: Id): Option<string> {
  const { override } = recordIn(byUser, userId);
  return override === null ? None : Some(override);
}

export function answeredIn(byUser: ByUser, userId: Id): readonly string[] {
  return recordIn(byUser, userId).answered;
}

const withOverride = (byUser: ByUser, userId: Id, override: string | null): TimezoneDisplayStoreState => ({
  byUser: { ...byUser, [userId]: { override, answered: recordIn(byUser, userId).answered } },
});

const withAnswered = (byUser: ByUser, userId: Id, answered: string[]): TimezoneDisplayStoreState => ({
  byUser: { ...byUser, [userId]: { override: recordIn(byUser, userId).override, answered } },
});

const isPlainObject = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw);

function sanitizeRecord(raw: unknown): Option<UserRecord> {
  if (!isPlainObject(raw) || !Array.isArray(raw.answered)) return None;
  const { override, answered } = raw;
  return Some({
    override: typeof override === "string" && override !== "" ? override : null,
    answered: answered.filter((pair) => typeof pair === "string"),
  });
}

/** Whatever storage held, as records that are safe to read; anything malformed is dropped. */
export function sanitizeByUser(raw: unknown): ByUser {
  if (!isPlainObject(raw)) return {};
  // Assigning a stored "__proto__" key would replace the result's prototype; no user has that id.
  return Object.fromEntries(
    Object.entries(raw).flatMap(([userId, value]): [string, UserRecord][] => {
      const record = sanitizeRecord(value);
      return record.some && userId !== "__proto__" ? [[userId, record.val]] : [];
    })
  );
}

export const createTimezoneDisplayStore = () => {
  return create<TimezoneDisplayStore>()(
    devtools(
      persist(
        (set, get) => ({
          byUser: {},

          overrideFor: (userId) => overrideIn(get().byUser, userId),
          answeredFor: (userId) => answeredIn(get().byUser, userId),

          setOverride: (userId, zone) => {
            set((prev) => withOverride(prev.byUser, userId, zone));
          },

          clearOverride: (userId) => {
            if (overrideIn(get().byUser, userId).none) return;
            set((prev) => withOverride(prev.byUser, userId, null));
          },

          markAnswered: (userId, pair) => {
            const answered = answeredIn(get().byUser, userId);
            if (answered.includes(pair)) return;
            set((prev) => withAnswered(prev.byUser, userId, [...answered, pair]));
          },
        }),
        {
          // A device choice, keyed by user id; it outlives the session.
          name: TIMEZONE_DISPLAY_STORAGE_KEY,
          storage: createJSONStorage(() => localStorage),
          partialize: ({ byUser }) => ({ byUser }),
          // Storage is outside our control; never let it crash the app root.
          merge: (persisted, current) =>
            isPlainObject(persisted) ? { ...current, byUser: sanitizeByUser(persisted.byUser) } : current,
          version: 1,
        }
      )
    )
  );
};

export type TimezoneDisplayStoreApi = ReturnType<typeof createTimezoneDisplayStore>;
