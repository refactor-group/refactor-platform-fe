import { RelationshipRole } from "@/types/relationship-role";
import { PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector";

/**
 * Non-role extents for an after-session lock: locks nobody, or everybody.
 * Composed with `RelationshipRole` to form `AfterSessionLockScope` so the two
 * roles are reused rather than redeclared.
 */
export enum LockExtent {
  None = "None",
  Both = "Both",
}

/** Who an after-session lock applies to: a single role, nobody, or everybody. */
export type AfterSessionLockScope = RelationshipRole | LockExtent;

/** Per-concern after-session lock scopes for a coaching session panel. */
export interface AfterSessionLock {
  /**
   * Agreements and action deletion. Goals never lock after a session: a goal
   * belongs to the relationship, not the session.
   */
  sections: AfterSessionLockScope;
  /** The "add a new topic" affordance. */
  newTopic: AfterSessionLockScope;
}

/** Nothing locked — the default before a session has ended. */
export const NO_AFTER_SESSION_LOCK: AfterSessionLock = {
  sections: LockExtent.None,
  newTopic: LockExtent.None,
};

/** Whether `viewerRole` falls within `scope`, i.e. is locked. */
export function isLockedFor(
  scope: AfterSessionLockScope,
  viewerRole: RelationshipRole
): boolean {
  switch (scope) {
    case LockExtent.None:
      return false;
    case LockExtent.Both:
      return true;
    case RelationshipRole.Coach:
      // A colleague holds the coach's privileges.
      return (
        viewerRole === RelationshipRole.Coach ||
        viewerRole === RelationshipRole.Colleague
      );
    case RelationshipRole.Coachee:
      return viewerRole === RelationshipRole.Coachee;
    case RelationshipRole.Colleague:
      return viewerRole === RelationshipRole.Colleague;
  }
}

/** Panel sections `viewerRole` can't add to under `lock`, from the panel or the notes. */
export function addLockedSections(
  lock: AfterSessionLock,
  viewerRole: RelationshipRole
): readonly PanelSection[] {
  return isLockedFor(lock.sections, viewerRole) ? [PanelSection.Agreements] : [];
}
