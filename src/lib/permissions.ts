export type Role = 'owner' | 'manager' | 'cashier' | 'barista';

export const ROLES = ['owner', 'manager', 'cashier', 'barista'] as const;

export const PERMISSIONS = [
  'manage_users',
  'manage_menu',
  'take_order',
  'mark_payment',
  'apply_discount',
  'approve_refund',
  'record_remake',
  'complete_remake',
  'manage_stock',
  'view_reports',
  'view_queue',
  'mark_preparing_ready',
  'mark_claimed',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

// Source of truth: docs/specifications/roles-permissions.md §3. Deny by default.
const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  owner: new Set<Permission>(PERMISSIONS),
  manager: new Set<Permission>([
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
  ]),
  cashier: new Set<Permission>([
    'take_order',
    'mark_payment',
    'apply_discount',
    'record_remake',
    'view_queue',
    'mark_claimed',
  ]),
  barista: new Set<Permission>(['view_queue', 'mark_preparing_ready', 'complete_remake']),
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}
