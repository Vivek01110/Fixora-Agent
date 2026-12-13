import { InvalidTransitionError } from '../types/errors.js';

export const CASE_STATES = [
  'intake',
  'triage',
  'investigating',
  'specifying',
  'awaiting_approval',
  'in_delivery',
  'verifying',
  'closed',
  'reopened',
  'escalated',
] as const;

export type CaseState = (typeof CASE_STATES)[number];

export const CASE_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

export type CasePriority = (typeof CASE_PRIORITIES)[number];

/**
 * Authoritative state machine transitions enforced in application code.
 */
export const CASE_TRANSITIONS: Readonly<Record<CaseState, readonly CaseState[]>> = {
  intake: ['triage', 'escalated'],
  triage: ['investigating', 'specifying', 'awaiting_approval', 'escalated', 'closed'],
  investigating: ['specifying', 'awaiting_approval', 'in_delivery', 'verifying', 'escalated'],
  specifying: ['investigating', 'awaiting_approval', 'escalated'],
  awaiting_approval: ['in_delivery', 'specifying', 'investigating', 'escalated', 'closed'],
  in_delivery: ['verifying', 'investigating', 'escalated'],
  verifying: ['closed', 'reopened', 'investigating', 'escalated'],
  closed: ['reopened'],
  reopened: ['triage', 'investigating', 'specifying', 'escalated'],
  escalated: ['triage', 'investigating', 'specifying', 'awaiting_approval', 'closed'],
};

export function getAllowedNextStates(fromState: CaseState): readonly CaseState[] {
  return CASE_TRANSITIONS[fromState];
}

export function canTransitionCase(fromState: CaseState, toState: CaseState): boolean {
  if (fromState === toState) {
    return false;
  }
  return CASE_TRANSITIONS[fromState].includes(toState);
}

export function assertValidCaseTransition(fromState: CaseState, toState: CaseState): void {
  if (!canTransitionCase(fromState, toState)) {
    throw new InvalidTransitionError(fromState, toState);
  }
}
