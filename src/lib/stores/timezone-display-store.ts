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

const withRecord = (byUser: ByUser, userId: Id, change: Partial<UserRecord>): TimezoneDisplayStoreState => ({
  byUser: { ...byUser, [userId]: { ...recordIn(byUser, userId), ...change } },
});

export const createTimezoneDisplayStore = () => {
  return create<TimezoneDisplayStore>()(
    devtools(
      persist(
        (set, get) => ({
          byUser: {},

          overrideFor: (userId) => overrideIn(get().byUser, userId),
          answeredFor: (userId) => answeredIn(get().byUser, userId),

          setOverride: (userId, zone) => {
            set((prev) => withRecord(prev.byUser, userId, { override: zone }));
          },

          clearOverride: (userId) => {
            if (overrideIn(get().byUser, userId).none) return;
            set((prev) => withRecord(prev.byUser, userId, { override: null }));
          },

          markAnswered: (userId, pair) => {
            const answered = answeredIn(get().byUser, userId);
            if (answered.includes(pair)) return;
            set((prev) => withRecord(prev.byUser, userId, { answered: [...answered, pair] }));
          },
        }),
        {
          // A device choice, keyed by user id; it outlives the session.
          name: TIMEZONE_DISPLAY_STORAGE_KEY,
          storage: createJSONStorage(() => localStorage),
          partialize: ({ byUser }) => ({ byUser }),
          version: 1,
        }
      )
    )
  );
};

export type TimezoneDisplayStoreApi = ReturnType<typeof createTimezoneDisplayStore>;
