import { pgEnum } from 'drizzle-orm/pg-core';
import { CASE_PRIORITIES, CASE_STATES, USER_ROLES } from '@resolveai/shared';

export const userRoleEnum = pgEnum('user_role', USER_ROLES);
export const caseStateEnum = pgEnum('case_state', CASE_STATES);
export const casePriorityEnum = pgEnum('case_priority', CASE_PRIORITIES);
export const policyDecisionEnum = pgEnum('policy_decision', ['allow', 'require_approval', 'deny']);
export const approvalStatusEnum = pgEnum('approval_status', ['pending', 'approved', 'rejected']);
export const questionStatusEnum = pgEnum('question_status', ['open', 'answered', 'dismissed']);
export const hypothesisStatusEnum = pgEnum('hypothesis_status', [
  'proposed',
  'testing',
  'confirmed',
  'rejected',
]);
