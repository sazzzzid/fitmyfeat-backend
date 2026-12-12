import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canAdministerRole, type RoleFacts } from './role-access.js';

const roleFacts: fc.Arbitrary<RoleFacts> = fc.record({
  name: fc.oneof(
    fc.constant('Super_Admin'),
    fc.constantFrom(
      'Platform_Admin',
      'Support_Admin',
      'Gym_Owner',
      'Gym_Staff',
    ),
    fc.string({ minLength: 1, maxLength: 12 }),
  ),
  rank: fc.integer({ min: 0, max: 100 }),
  privileged: fc.boolean(),
});

describe('role administration properties', () => {
  it('Feature: production-hardening, BE-P0-01: two roles never administer each other unless both are Super_Admin', () => {
    fc.assert(
      fc.property(roleFacts, roleFacts, (a, b) => {
        const mutual = canAdministerRole(a, b) && canAdministerRole(b, a);
        const bothSuper = a.name === 'Super_Admin' && b.name === 'Super_Admin';
        expect(mutual).toBe(mutual && bothSuper);
      }),
    );
  });

  it('Feature: production-hardening, BE-P0-01: only Super_Admin administers Super_Admin', () => {
    fc.assert(
      fc.property(roleFacts, (actor) => {
        const target: RoleFacts = {
          name: 'Super_Admin',
          rank: 100,
          privileged: true,
        };
        expect(canAdministerRole(actor, target)).toBe(
          actor.name === 'Super_Admin',
        );
      }),
    );
  });

  it('Feature: production-hardening, BE-P0-01: a non-Super_Admin needs a strictly higher rank and, for a privileged target, privilege', () => {
    fc.assert(
      fc.property(roleFacts, roleFacts, (actor, target) => {
        fc.pre(actor.name !== 'Super_Admin' && target.name !== 'Super_Admin');
        const expected =
          actor.rank > target.rank && (!target.privileged || actor.privileged);
        expect(canAdministerRole(actor, target)).toBe(expected);
      }),
    );
  });
});
