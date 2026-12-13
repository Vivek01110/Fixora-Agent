import { describe, expect, it } from 'vitest';
import {
  CASE_STATES,
  CASE_TRANSITIONS,
  InvalidTransitionError,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  USER_ROLES,
  assertValidCaseTransition,
  canTransitionCase,
  hasPermission,
  hasRole,
} from '../index.js';

describe('case transition table', () => {
  it('defines transition rules for every case state', () => {
    for (const state of CASE_STATES) {
      expect(Array.isArray(CASE_TRANSITIONS[state])).toBe(true);
    }
  });

  it('allows valid state transitions', () => {
    expect(canTransitionCase('intake', 'triage')).toBe(true);
    expect(canTransitionCase('triage', 'investigating')).toBe(true);
    expect(canTransitionCase('verifying', 'closed')).toBe(true);
    expect(canTransitionCase('closed', 'reopened')).toBe(true);
    expect(() => assertValidCaseTransition('intake', 'triage')).not.toThrow();
  });

  it('rejects illegal and self state transitions', () => {
    expect(canTransitionCase('intake', 'closed')).toBe(false);
    expect(canTransitionCase('intake', 'in_delivery')).toBe(false);
    expect(canTransitionCase('closed', 'intake')).toBe(false);
    expect(canTransitionCase('triage', 'triage')).toBe(false);

    expect(() => assertValidCaseTransition('intake', 'closed')).toThrow(InvalidTransitionError);
  });
});

describe('RBAC permission matrix', () => {
  it('defines permissions for every role', () => {
    for (const role of USER_ROLES) {
      expect(Array.isArray(ROLE_PERMISSIONS[role])).toBe(true);
    }
  });

  it('restricts requester to own cases without transitions or approvals', () => {
    expect(hasPermission('requester', 'cases:create')).toBe(true);
    expect(hasPermission('requester', 'cases:read_own')).toBe(true);
    expect(hasPermission('requester', 'cases:read_all')).toBe(false);
    expect(hasPermission('requester', 'cases:transition')).toBe(false);
    expect(hasPermission('requester', 'approvals:decide')).toBe(false);
  });

  it('grants approver approval decision rights and admin all permissions', () => {
    expect(hasPermission('engineer', 'approvals:decide')).toBe(false);
    expect(hasPermission('approver', 'approvals:decide')).toBe(true);
    expect(hasRole('approver', ['approver', 'admin'])).toBe(true);

    for (const permission of PERMISSIONS) {
      expect(hasPermission('admin', permission)).toBe(true);
    }
  });
});
