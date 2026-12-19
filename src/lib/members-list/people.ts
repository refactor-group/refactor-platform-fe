import type { Id } from "@/types/general";
import { compareByFullName, Role, type InviteStatus, type User } from "@/types/user";
import { RelationshipKind, type CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { getOrganizationMembershipRole } from "@/lib/utils/user-roles";
import type { Option } from "@/types/option";

export enum LinkKind {
  Coaching = "coaching",
  Colleague = "colleague",
}

export enum RoleFilter {
  All = "all",
  Admins = "admins",
  Members = "members",
}

/** One member, normalized once from `User`. */
export interface MemberEntry {
  id: Id;
  user: User;
  fullName: string;
  firstName: string;
  email: string;
  membership: Option<Role>;
  invite: InviteStatus;
  isSelf: boolean;
  /** Ids, each list by name. */
  coaches: Id[];
  coachees: Id[];
  colleagues: Id[];
  relationships: CoachingRelationshipWithUserNames[];
}

export const isAdminMembership = (membership: Option<Role>): boolean =>
  membership.some && (membership.val === Role.Admin || membership.val === Role.SuperAdmin);

export const inAnyRelationship = (entry: MemberEntry): boolean =>
  entry.coaches.length + entry.coachees.length + entry.colleagues.length > 0;

interface Links {
  coaches: Set<Id>;
  coachees: Set<Id>;
  colleagues: Set<Id>;
  relationships: CoachingRelationshipWithUserNames[];
}

function linksByUser(users: User[], relationships: CoachingRelationshipWithUserNames[]): Map<Id, Links> {
  const links = new Map<Id, Links>(
    users.map((u) => [u.id, { coaches: new Set(), coachees: new Set(), colleagues: new Set(), relationships: [] }])
  );
  for (const relationship of relationships) {
    const { coach_id: a, coachee_id: b } = relationship;
    const [linksA, linksB] = [links.get(a), links.get(b)];
    linksA?.relationships.push(relationship);
    linksB?.relationships.push(relationship);
    if (!linksA || !linksB) continue;
    switch (relationship.kind) {
      case RelationshipKind.Coaching:
        linksA.coachees.add(b);
        linksB.coaches.add(a);
        break;
      case RelationshipKind.Colleague:
        linksA.colleagues.add(b);
        linksB.colleagues.add(a);
        break;
      default: {
        const _exhaustive: never = relationship.kind;
        throw new Error(`Unhandled relationship kind: ${_exhaustive}`);
      }
    }
  }
  return links;
}

/** Every member by id. Links to anyone not in `users` are dropped. */
export function memberEntries(
  users: User[],
  relationships: CoachingRelationshipWithUserNames[],
  organizationId: Id,
  selfId: Id
): Map<Id, MemberEntry> {
  const usersById = new Map(users.map((u) => [u.id, u]));
  const byName = (ids: Set<Id>) =>
    [...ids].sort((a, b) => compareByFullName(usersById.get(a)!, usersById.get(b)!));
  const links = linksByUser(users, relationships);

  return new Map(
    users.map((user) => {
      const own = links.get(user.id)!;
      const entry: MemberEntry = {
        id: user.id,
        user,
        fullName: `${user.first_name} ${user.last_name}`,
        firstName: user.first_name,
        email: user.email,
        membership: getOrganizationMembershipRole(user, organizationId),
        invite: user.invite_status ?? "active",
        isSelf: user.id === selfId,
        coaches: byName(own.coaches),
        coachees: byName(own.coachees),
        colleagues: byName(own.colleagues),
        relationships: own.relationships,
      };
      return [user.id, entry];
    })
  );
}

/** The signed-in person first, then everyone by name. */
export function entriesInOrder(entries: ReadonlyMap<Id, MemberEntry>): MemberEntry[] {
  return [...entries.values()].sort(
    (a, b) => Number(b.isSelf) - Number(a.isSelf) || compareByFullName(a.user, b.user)
  );
}
