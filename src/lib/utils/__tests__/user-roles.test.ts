import { describe, it, expect } from 'vitest';
import { getOrganizationMembershipRole } from '../user-roles';
import { Some, None } from '@/types/option';
import { User, Role } from '@/types/user';
import { DateTime } from 'ts-luxon';

describe('getOrganizationMembershipRole', () => {
  const now = DateTime.now();
  const organizationId = 'org-123';

  const createUser = (
    roles: Array<{ role: Role; organization_id: string | null }>
  ): User => ({
    id: 'user-1',
    email: 'test@example.com',
    first_name: 'Test',
    last_name: 'User',
    display_name: 'Test User',
    timezone: 'UTC',
    roles: roles.map((r, idx) => ({
      id: `role-${idx}`,
      user_id: 'user-1',
      role: r.role,
      organization_id: r.organization_id,
      created_at: now.toISO(),
      updated_at: now.toISO(),
    })),
  });

  it('returns the membership role of a plain organization member', () => {
    const user = createUser([{ role: Role.User, organization_id: organizationId }]);

    expect(getOrganizationMembershipRole(user, organizationId)).toEqual(
      Some(Role.User)
    );
  });

  it('returns the role for the requested organization, not another one', () => {
    const user = createUser([
      { role: Role.Admin, organization_id: 'other-org' },
      { role: Role.User, organization_id: organizationId },
    ]);

    expect(getOrganizationMembershipRole(user, organizationId)).toEqual(
      Some(Role.User)
    );
    expect(getOrganizationMembershipRole(user, 'other-org')).toEqual(
      Some(Role.Admin)
    );
  });

  it('returns None for a global SuperAdmin with no membership row', () => {
    const user = createUser([{ role: Role.SuperAdmin, organization_id: null }]);

    expect(getOrganizationMembershipRole(user, organizationId)).toEqual(None);
  });

  it('returns None for a non-member', () => {
    const user = createUser([{ role: Role.User, organization_id: 'other-org' }]);

    expect(getOrganizationMembershipRole(user, organizationId)).toEqual(None);
  });
});
