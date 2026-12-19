import { createMockRelationship, createMockUser, createMockUserRole } from "../../test-utils";
import { RelationshipKind, type CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { Role, type InviteStatus, type User } from "@/types/user";

export const ORG = "org-1";

interface PersonOptions {
  admin?: boolean;
  invite?: InviteStatus | null;
  email?: string;
  displayName?: string;
}

export function person(id: string, first: string, last: string, options: PersonOptions = {}): User {
  return createMockUser({
    id,
    first_name: first,
    last_name: last,
    display_name: options.displayName ?? `${first} ${last}`,
    email: options.email ?? `${first.toLowerCase()}@example.com`,
    invite_status: options.invite ?? null,
    roles: [
      createMockUserRole({
        id: `role-${id}`,
        user_id: id,
        organization_id: ORG,
        role: options.admin ? Role.Admin : Role.User,
      }),
    ],
  });
}

let relationshipCount = 0;

function relationship(a: User, b: User, kind: RelationshipKind): CoachingRelationshipWithUserNames {
  relationshipCount += 1;
  return createMockRelationship(
    { id: `rel-${relationshipCount}`, coach_id: a.id, coachee_id: b.id, kind },
    {
      coach: { id: a.id, first_name: a.first_name, last_name: a.last_name, email: a.email },
      coachee: { id: b.id, first_name: b.first_name, last_name: b.last_name, email: b.email },
    }
  );
}

export const coaching = (coach: User, coachee: User) => relationship(coach, coachee, RelationshipKind.Coaching);
export const colleagues = (a: User, b: User) => relationship(a, b, RelationshipKind.Colleague);

/** The people in the design's drawings, plus Nina and Omar so Sarah has four coaches. */
export function drawing() {
  const jim = person("jim", "Jim", "Hodapp", { admin: true, email: "jim@refactorcoach.com" });
  const mark = person("mark", "Mark", "Richardson", { admin: true, email: "mark@refactorcoach.com" });
  const ehab = person("ehab", "Ehab", "Bandar", { email: "ehab@bigtable.co" });
  const caleb = person("caleb", "Caleb", "Ortiz", { email: "caleb@northside.io" });
  const priya = person("priya", "Priya", "Raman", { invite: "pending", email: "priya@acme.co" });
  const sarah = person("sarah", "Sarah", "Kim", { email: "sarah@lumen.dev" });
  const tess = person("tess", "Tess", "Moreau", { invite: "expired", email: "tess@harbor.org" });
  const nina = person("nina", "Nina", "Park");
  const omar = person("omar", "Omar", "Haddad");
  const users = [tess, sarah, priya, omar, nina, mark, jim, ehab, caleb];
  const relationships = [
    coaching(jim, ehab),
    coaching(jim, priya),
    coaching(jim, sarah),
    coaching(mark, sarah),
    coaching(nina, sarah),
    coaching(omar, sarah),
    coaching(ehab, caleb),
    colleagues(jim, mark),
  ];
  return { jim, mark, ehab, caleb, priya, sarah, tess, nina, omar, users, relationships };
}
