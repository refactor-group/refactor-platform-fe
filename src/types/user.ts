import { Id } from "@/types/general";
import { FALLBACK_DURATION_MINUTES } from "@/types/coaching-session-duration";
import type { RelationshipKind } from "@/types/coaching-relationship";

/**
 * Represents a user role assignment within an organization or at the system level.
 */
export interface UserRole {
  id: Id;
  user_id: Id;
  role: Role;
  organization_id: Id | null;
  created_at: string;
  updated_at: string;
}

/**
 * Discriminated union representing the state of a user's role for the current organization.
 * Use this type to handle role checks with proper error handling.
 */
export type UserRoleState =
  | { status: 'success'; role: Role; hasAccess: true }
  | { status: 'no_roles'; role: null; hasAccess: false; reason: 'USER_HAS_NO_ROLES' }
  | { status: 'no_access'; role: null; hasAccess: false; reason: 'NO_ORG_ACCESS'; organizationId: string }
  | { status: 'no_org_selected'; role: null; hasAccess: false; reason: 'NO_ORG_SELECTED' };

// The backend's default for a user who hasn't set their hours.
export const WORKING_HOURS_START_FALLBACK = "08:00";
export const WORKING_HOURS_END_FALLBACK = "17:30";

/** The backend's default. */
export const RESCHEDULE_NOTICE_HOURS_FALLBACK = 24;

export type InviteStatus = "active" | "pending" | "expired";

// This must always reflect the Rust struct on the backend entity::users::Model
export interface User {
  id: Id;
  email: string;
  password?: string;
  first_name: string;
  last_name: string;
  display_name: string;
  timezone: string;
  default_coaching_session_duration_minutes: number;
  /** "HH:MM" on a 30-minute step. */
  working_hours_start: string;
  working_hours_end: string;
  /** Hours before a session they coach that its coachee can still ask to move it. */
  reschedule_notice_hours: number;
  roles: UserRole[];
  invite_status: InviteStatus | null;
}

/** What the profile form edits; saved alone so it can't overwrite preferences set elsewhere. */
export type UserProfileUpdate = Pick<User, "email" | "first_name" | "last_name" | "display_name" | "timezone">;

/** A profile save; changing the email also needs the current password. */
export type UserProfileSave = UserProfileUpdate | (UserProfileUpdate & { current_password: string });

/** A user PUT that changes only these fields; the backend leaves absent ones as they are. */
export type UserPreferencesUpdate = Partial<
  Pick<
    User,
    "default_coaching_session_duration_minutes" | "working_hours_start" | "working_hours_end" | "reschedule_notice_hours"
  >
>;

/**
 * Narrow projection returned by the email lookup. Deliberately not `User`: the
 * server sends only these fields, so reaching for roles or timezone on a lookup
 * result fails at compile time instead of rendering undefined.
 */
export interface UserLookupResult {
  id: Id;
  first_name: string;
  last_name: string;
  email: string;
}

export interface NewUser {
  first_name: string;
  last_name: string;
  display_name: string;
  email: string;
  password?: string;
  timezone: string;
  /// A relationship made in the same request. Omitted for none.
  relationship?: InviteRelationship;
}

/** Coaching: `with_user_id` coaches the invitee. Colleague: the other colleague. */
export interface InviteRelationship {
  with_user_id: Id;
  kind: RelationshipKind;
}

export interface NewUserPassword {
  current_password: string;
  new_password: string;
  confirm_password: string;
}

export enum Role {
  User = "User",
  Admin = "Admin",
  SuperAdmin = "SuperAdmin"
}

export function parseUser(data: unknown): User {
  if (!isUser(data)) {
    throw new Error("Invalid User object data");
  }
  return {
    id: data.id,
    email: data.email,
    password: data.password,
    first_name: data.first_name,
    last_name: data.last_name,
    display_name: data.display_name,
    timezone: data.timezone || "UTC",
    default_coaching_session_duration_minutes:
      data.default_coaching_session_duration_minutes ?? FALLBACK_DURATION_MINUTES,
    working_hours_start: data.working_hours_start ?? WORKING_HOURS_START_FALLBACK,
    working_hours_end: data.working_hours_end ?? WORKING_HOURS_END_FALLBACK,
    reschedule_notice_hours: data.reschedule_notice_hours ?? RESCHEDULE_NOTICE_HOURS_FALLBACK,
    roles: data.roles,
    invite_status: data.invite_status,
  };
}

function isUser(value: unknown): value is User {
  if (!value || typeof value !== "object") {
    return false;
  }
  const object = value as Record<string, unknown>;

  return (
    (typeof object.id === "string" &&
      typeof object.email === "string" &&
      typeof object.first_name === "string" &&
      typeof object.last_name === "string" &&
      typeof object.display_name === "string") ||
    typeof object.password === "string" // password is optional
  );
}

export function defaultUser(): User {
  return {
    id: "",
    email: "",
    password: "",
    first_name: "",
    last_name: "",
    display_name: "",
    timezone: "UTC",
    default_coaching_session_duration_minutes: FALLBACK_DURATION_MINUTES,
    working_hours_start: WORKING_HOURS_START_FALLBACK,
    working_hours_end: WORKING_HOURS_END_FALLBACK,
    reschedule_notice_hours: RESCHEDULE_NOTICE_HOURS_FALLBACK,
    roles: [],
    invite_status: null,
  };
}

/**
 * Determines the appropriate role for a user within a given organization context.
 *
 * @param roles - Array of UserRole assignments for the user
 * @param organizationId - The current organization ID, or null for system-level context
 * @returns The Role for the user in the given organization context, or null if no matching role
 */
export function getUserRoleForOrganization(
  roles: UserRole[],
  organizationId: Id | null
): Role | null {
  // SuperAdmin users have global access (organization_id is null)
  const superAdminRole = roles.find(
    (r) => r.role === Role.SuperAdmin && r.organization_id === null
  );
  if (superAdminRole) {
    return Role.SuperAdmin;
  }

  // Find role matching the current organization
  const orgRole = roles.find((r) => r.organization_id === organizationId);
  return orgRole?.role ?? null;
}

/** Admins and SuperAdmins manage an organization's members. */
export function isAdminRole(role: Role | null): boolean {
  return role === Role.Admin || role === Role.SuperAdmin;
}

/**
 * Checks if the user has administrative privileges (Admin or SuperAdmin).
 * Note: Admin has org-scoped privileges, SuperAdmin has global privileges.
 *
 * @param roleState - The user's role state from useCurrentUserRole
 * @returns true if user is Admin or SuperAdmin
 */
export function isAdminOrSuperAdmin(roleState: UserRoleState): boolean {
  return roleState.hasAccess && isAdminRole(roleState.role);
}

/**
 * Checks whether the user is a system-level SuperAdmin (a role assignment with
 * no organization scope). Reads the roles array directly so it is independent of
 * any selected organization — unlike useCurrentUserRole(), which requires an org
 * context. Use this to gate platform-wide features (e.g. the /admin section).
 *
 * @param roles - Array of UserRole assignments for the user
 * @returns true if the user has a SuperAdmin role with no organization scope
 */
export function isSuperAdmin(roles: UserRole[]): boolean {
  // Loose `== null` tolerates a role serialized with organization_id omitted
  // (undefined) as well as explicit null, matching isOrganizationArchived.
  return roles.some(
    (r) => r.role === Role.SuperAdmin && r.organization_id == null
  );
}

/** Whether search returns people for this user: the backend finds them only for admins. */
export function canSearchPeople(roles: UserRole[]): boolean {
  return roles.some((r) => isAdminRole(r.role));
}

/**
 * Whether adding an *existing* account to an organization can do anything for
 * this user.
 *
 * The lookup behind that flow returns users who belong to an organization the
 * requester administers, and — since backend `feat/readd-former-organization-member`
 * — also users with a prior recorded role change in one. That second half is why
 * a single administered organization is enough: it makes former members findable,
 * so an admin can recover someone they removed. Adding a *current* member is
 * still rejected as a conflict. A SuperAdmin sees every account.
 *
 * Removals predating the backend's `user_role_changes` history are not
 * recoverable this way and still need a SuperAdmin.
 *
 * @param roles - Every role assignment the user holds, across all organizations
 * @returns true when the add-existing-member flow has candidates to offer
 */
export function canAddExistingMembers(roles: UserRole[]): boolean {
  if (isSuperAdmin(roles)) return true;

  return roles.some((r) => r.role === Role.Admin && r.organization_id != null);
}

/** Name order everywhere: case and accents ignored. */
export const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

export function compareByFullName(
  a: Pick<User, "first_name" | "last_name">,
  b: Pick<User, "first_name" | "last_name">
): number {
  return nameCollator.compare(`${a.first_name} ${a.last_name}`, `${b.first_name} ${b.last_name}`);
}

/**
 * Sorts users alphabetically by name, with the option to place a specific user first.
 *
 * @param users - Array of users to sort
 * @param currentUserId - Optional ID of the user to place first in the list
 * @returns Sorted array with current user first (if provided), then alphabetically by full name
 */
export function sortUsersAlphabetically(users: User[], currentUserId?: Id): User[] {
  return [...users].sort((a, b) => {
    if (currentUserId) {
      if (a.id === currentUserId) return -1;
      if (b.id === currentUserId) return 1;
    }
    return compareByFullName(a, b);
  });
}
