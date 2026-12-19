import {
  useUiPreferencesHydrated,
  useUiPreferencesStore,
} from "@/lib/providers/ui-preferences-state-store-provider";
import type { Id } from "@/types/general";
import { MembersView } from "@/lib/members-list/view";

export interface MembersViewChoice {
  /** False until the stored view has loaded, so a stored All people never flashes the default. */
  hydrated: boolean;
  view: MembersView;
  setView: (view: MembersView) => void;
}

const isMembersView = (value: unknown): value is MembersView =>
  Object.values(MembersView).includes(value as MembersView);

/** The Members page view this user last chose, By relationship until they choose. */
export function useMembersView(userId: Id): MembersViewChoice {
  const hydrated = useUiPreferencesHydrated();
  const stored: unknown = useUiPreferencesStore((s) => s.membersView[userId]);
  const setMembersView = useUiPreferencesStore((s) => s.setMembersView);
  return {
    hydrated,
    view: isMembersView(stored) ? stored : MembersView.Relationship,
    setView: (view) => setMembersView(userId, view),
  };
}
