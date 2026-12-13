export const USER_ROLES = [
  'requester',
  'product_manager',
  'engineer',
  'approver',
  'admin',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const PERMISSIONS = [
  'cases:create',
  'cases:read_own',
  'cases:read_all',
  'cases:transition',
  'cases:assign',
  'audit:read',
  'approvals:decide',
  'users:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * Authoritative RBAC permission matrix enforced by API middleware and services.
 */
export const ROLE_PERMISSIONS: Readonly<Record<UserRole, readonly Permission[]>> = {
  requester: ['cases:create', 'cases:read_own'],
  product_manager: [
    'cases:create',
    'cases:read_own',
    'cases:read_all',
    'cases:transition',
    'cases:assign',
    'audit:read',
  ],
  engineer: [
    'cases:create',
    'cases:read_own',
    'cases:read_all',
    'cases:transition',
    'cases:assign',
    'audit:read',
  ],
  approver: [
    'cases:create',
    'cases:read_own',
    'cases:read_all',
    'cases:transition',
    'audit:read',
    'approvals:decide',
  ],
  admin: [
    'cases:create',
    'cases:read_own',
    'cases:read_all',
    'cases:transition',
    'cases:assign',
    'audit:read',
    'approvals:decide',
    'users:manage',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasRole(role: UserRole, allowedRoles: readonly UserRole[]): boolean {
  return allowedRoles.includes(role);
}
