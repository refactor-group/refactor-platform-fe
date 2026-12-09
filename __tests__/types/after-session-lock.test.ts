import { describe, it, expect } from "vitest";
import { RelationshipRole } from "@/types/relationship-role";
import {
  LockExtent,
  isLockedFor,
  addLockedSections,
  NO_AFTER_SESSION_LOCK,
} from "@/types/after-session-lock";
import { PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector";

describe("isLockedFor", () => {
  it("None locks neither role", () => {
    expect(isLockedFor(LockExtent.None, RelationshipRole.Coach)).toBe(false);
    expect(isLockedFor(LockExtent.None, RelationshipRole.Coachee)).toBe(false);
  });

  it("Both locks either role", () => {
    expect(isLockedFor(LockExtent.Both, RelationshipRole.Coach)).toBe(true);
    expect(isLockedFor(LockExtent.Both, RelationshipRole.Coachee)).toBe(true);
  });

  it("Coachee locks only the coachee", () => {
    expect(isLockedFor(RelationshipRole.Coachee, RelationshipRole.Coachee)).toBe(true);
    expect(isLockedFor(RelationshipRole.Coachee, RelationshipRole.Coach)).toBe(false);
  });

  it("Coach locks the coach and colleagues", () => {
    expect(isLockedFor(RelationshipRole.Coach, RelationshipRole.Coach)).toBe(true);
    expect(isLockedFor(RelationshipRole.Coach, RelationshipRole.Colleague)).toBe(true);
    expect(isLockedFor(RelationshipRole.Coach, RelationshipRole.Coachee)).toBe(false);
  });

  it("Coachee leaves colleagues unlocked", () => {
    expect(isLockedFor(RelationshipRole.Coachee, RelationshipRole.Colleague)).toBe(false);
  });

  it("NO_AFTER_SESSION_LOCK locks nothing for anyone", () => {
    for (const role of [RelationshipRole.Coach, RelationshipRole.Coachee]) {
      expect(isLockedFor(NO_AFTER_SESSION_LOCK.sections, role)).toBe(false);
      expect(isLockedFor(NO_AFTER_SESSION_LOCK.newTopic, role)).toBe(false);
    }
  });
});

describe("addLockedSections", () => {
  const ended = { sections: RelationshipRole.Coachee, newTopic: LockExtent.Both };

  it("locks only Agreements for the coachee once the session ends", () => {
    expect(addLockedSections(ended, RelationshipRole.Coachee)).toEqual([PanelSection.Agreements]);
  });

  it("locks nothing for the coach", () => {
    expect(addLockedSections(ended, RelationshipRole.Coach)).toEqual([]);
  });

  it("locks nothing before the session ends", () => {
    expect(addLockedSections(NO_AFTER_SESSION_LOCK, RelationshipRole.Coachee)).toEqual([]);
  });
});
