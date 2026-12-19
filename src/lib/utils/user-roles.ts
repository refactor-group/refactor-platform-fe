import { User, Role } from "@/types/user";
import { Id } from "@/types/general";
import { type Option, Some, None } from "@/types/option";

/**
 * Gets the user's membership role in one organization.
 *
 * Unlike {@link getUserRoleForOrganization}, a global SuperAdmin assignment
 * (`organization_id === null`) is not a membership here and yields None.
 */
export function getOrganizationMembershipRole(
  user: User,
  organizationId: Id
): Option<Role> {
  const membership = user.roles.find(
    (r) => r.organization_id === organizationId
  );
  return membership ? Some(membership.role) : None;
}
