import { describe, expect, it } from 'vitest';
import { can, PERMISSIONS, ROLES, type Permission, type Role } from '@/lib/permissions';

// Matrix from docs/specifications/roles-permissions.md §3.
const ALLOWED: Record<Role, Permission[]> = {
  owner: [...PERMISSIONS],
  manager: [
    'manage_menu',
    'take_order',
    'mark_payment',
    'apply_discount',
    'approve_refund',
    'record_remake',
    'manage_stock',
    'view_reports',
    'view_queue',
    'mark_claimed',
  ],
  cashier: ['take_order', 'mark_payment', 'apply_discount', 'record_remake', 'view_queue', 'mark_claimed'],
  barista: ['view_queue', 'mark_preparing_ready', 'complete_remake'],
};

describe('permission helper', () => {
  for (const role of ROLES) {
    for (const permission of PERMISSIONS) {
      const expected = ALLOWED[role].includes(permission);
      it(`${role} ${expected ? 'allowed' : 'denied'}: ${permission}`, () => {
        expect(can(role, permission)).toBe(expected);
      });
    }
  }

  it('denies by default for missing roles', () => {
    expect(can(null, 'manage_users')).toBe(false);
    expect(can(undefined, 'view_queue')).toBe(false);
  });
});
