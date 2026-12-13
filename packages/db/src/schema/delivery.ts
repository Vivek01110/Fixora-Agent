import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { cases, users } from './core.js';
import { approvalStatusEnum } from './enums.js';

export const requirements = pgTable(
  'requirements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    acceptanceCriteria: jsonb('acceptance_criteria').$type<string[]>().notNull().default([]),
    priority: text('priority').notNull().default('medium'),
    status: text('status').notNull().default('proposed'),
    supersedesId: uuid('supersedes_id').references((): AnyPgColumn => requirements.id, {
      onDelete: 'restrict',
    }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_requirements_case').on(table.caseId)],
);

export const prdVersions = pgTable(
  'prd_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    title: text('title').notNull(),
    contentMd: text('content_md').notNull(),
    structuredData: jsonb('structured_data').$type<Record<string, unknown>>().notNull().default({}),
    diffSummary: text('diff_summary').notNull().default(''),
    diffJson: jsonb('diff_json').$type<Record<string, unknown>>().notNull().default({}),
    acceptanceCriteria: jsonb('acceptance_criteria').$type<string[]>().notNull().default([]),
    successMetrics: jsonb('success_metrics').$type<string[]>().notNull().default([]),
    status: text('status').notNull().default('draft'),
    supersedesId: uuid('supersedes_id').references((): AnyPgColumn => prdVersions.id, {
      onDelete: 'restrict',
    }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_prd_versions_case_ver').on(table.caseId, table.version)],
);

export const approvals = pgTable(
  'approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    approvalType: text('approval_type').notNull(),
    targetType: text('target_type').notNull(),
    targetId: uuid('target_id').notNull(),
    status: approvalStatusEnum('status').notNull().default('pending'),
    requestedBy: text('requested_by').notNull(),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => [index('idx_approvals_case_status').on(table.caseId, table.status)],
);

export const tickets = pgTable(
  'tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    externalId: text('external_id'),
    externalUrl: text('external_url'),
    title: text('title').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull().default('open'),
    acceptanceCriteria: jsonb('acceptance_criteria').$type<string[]>().notNull().default([]),
    approvalId: uuid('approval_id').references(() => approvals.id, { onDelete: 'restrict' }),
    blockerReason: text('blocker_reason'),
    assignee: text('assignee'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_tickets_case_status').on(table.caseId, table.status)],
);

export const ticketDependencies = pgTable('ticket_dependencies', {
  id: uuid('id').defaultRandom().primaryKey(),
  ticketId: uuid('ticket_id')
    .notNull()
    .references(() => tickets.id, { onDelete: 'cascade' }),
  dependsOnTicketId: uuid('depends_on_ticket_id')
    .notNull()
    .references(() => tickets.id, { onDelete: 'cascade' }),
  dependencyType: text('dependency_type').notNull().default('blocks'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const followUps = pgTable(
  'follow_ups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    followUpType: text('follow_up_type').notNull().default('requester_update'),
    idempotencyKey: text('idempotency_key'),
    targetRole: text('target_role').notNull(),
    targetUserId: uuid('target_user_id').references(() => users.id, { onDelete: 'set null' }),
    channel: text('channel').notNull().default('in_app'),
    prompt: text('prompt').notNull(),
    status: text('status').notNull().default('pending'),
    attemptCount: integer('attempt_count').notNull().default(1),
    maxAttempts: integer('max_attempts').notNull().default(2),
    dueAt: timestamp('due_at', { withTimezone: true }),
    escalatedAt: timestamp('escalated_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_follow_ups_case_status').on(table.caseId, table.status)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    targetRole: text('target_role').notNull(),
    notificationType: text('notification_type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_notifications_user_case').on(table.userId, table.caseId)],
);

export const caseConflicts = pgTable(
  'case_conflicts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    stakeholderAName: text('stakeholder_a_name').notNull(),
    stakeholderARole: text('stakeholder_a_role').notNull(),
    statementA: text('statement_a').notNull(),
    recordedAAt: text('recorded_a_at').notNull(),
    stakeholderBName: text('stakeholder_b_name').notNull(),
    stakeholderBRole: text('stakeholder_b_role').notNull(),
    statementB: text('statement_b').notNull(),
    recordedBAt: text('recorded_b_at').notNull(),
    decisionOwnerRole: text('decision_owner_role').notNull().default('approver'),
    status: text('status').notNull().default('open'),
    resolutionOutcome: text('resolution_outcome'),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_case_conflicts_case_status').on(table.caseId, table.status)],
);

export const caseProposals = pgTable(
  'case_proposals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    faultFilePath: text('fault_file_path'),
    faultSummary: text('fault_summary').notNull(),
    proposedSolution: text('proposed_solution').notNull(),
    proposedCode: text('proposed_code'),
    unifiedDiff: text('unified_diff'),
    riskAssessment: text('risk_assessment'),
    testOutput: text('test_output'),
    testsPassed: boolean('tests_passed').notNull().default(false),
    status: text('status').notNull().default('proposed'),
    prNumber: integer('pr_number'),
    prUrl: text('pr_url'),
    editedBy: uuid('edited_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_case_proposals_case_created').on(table.caseId, table.createdAt)],
);
