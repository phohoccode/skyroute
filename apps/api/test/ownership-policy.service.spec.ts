import { describe, expect, it } from 'vitest';

import { OwnershipPolicyService } from '@api/common/policies/ownership-policy.service';
import { OwnershipForbiddenException } from '@api/modules/auth/auth.exceptions';
import { UserRole } from '@api/modules/users/entities/user.enums';

const policy = new OwnershipPolicyService();
const owner = { userId: '42', sessionId: '10', role: UserRole.USER };
const otherUser = { userId: '43', sessionId: '11', role: UserRole.USER };
const admin = { userId: '99', sessionId: '12', role: UserRole.ADMIN };

describe('OwnershipPolicyService', () => {
  it('allows an owner, including a numeric owner ID returned from persistence', () => {
    expect(policy.canAccess(owner, { ownerId: 42 })).toBe(true);
    expect(() => policy.assertCanAccess(owner, { ownerId: '42' })).not.toThrow();
  });

  it('rejects a non-owner without exposing resource details', () => {
    expect(policy.canAccess(otherUser, { ownerId: '42' })).toBe(false);
    expect(() => policy.assertCanAccess(otherUser, { ownerId: '42' })).toThrow(
      OwnershipForbiddenException,
    );
  });

  it('allows an administrator only when the resource policy explicitly opts in', () => {
    expect(policy.canAccess(admin, { ownerId: '42' })).toBe(false);
    expect(policy.canAccess(admin, { ownerId: '42' }, { allowAdminBypass: true })).toBe(true);
  });
});
