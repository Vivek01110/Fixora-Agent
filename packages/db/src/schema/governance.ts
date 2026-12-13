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
  vector,
} from 'drizzle-orm/pg-core';
import { cases, users } from './core.js';
import { caseStateEnum, policyDecisionEnum } from './enums.js';
import { decisions } from './investigation.js';

export const toolCalls = pgTable(
  'tool_calls',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id').references(() => cases.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    toolName: text('tool_name').notNull(),
    policyDecision: policyDecisionEnum('policy_decision').notNull(),
    input: jsonb('input').$type<Record<string, unknown>>().notNull().default({}),
    output: jsonb('output').$type<Record<string, unknown> | null>(),
    status: text('status').notNull().default('pending'),
    error: text('error'),
    durationMs: integer('duration_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_tool_calls_case_created').on(table.caseId, table.createdAt)],
);

export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id').references(() => cases.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorRole: text('actor_role').notNull(),
    eventType: text('event_type').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    fromState: caseStateEnum('from_state'),
    toState: caseStateEnum('to_state'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    requestId: text('request_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_audit_events_case_created').on(table.caseId, table.createdAt),
    index('idx_audit_events_type_created').on(table.eventType, table.createdAt),
  ],
);

export const knowledgeItems = pgTable(
  'knowledge_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id').notNull(),
    source: text('source').notNull().default('system'),
    title: text('title').notNull(),
    content: text('content').notNull(),
    status: text('status').notNull().default('active'),
    isApproved: boolean('is_approved').notNull().default(false),
    supersedesId: uuid('supersedes_id').references((): AnyPgColumn => knowledgeItems.id, {
      onDelete: 'set null',
    }),
    conflictWithId: uuid('conflict_with_id').references((): AnyPgColumn => knowledgeItems.id, {
      onDelete: 'set null',
    }),
    sourceDate: timestamp('source_date', { withTimezone: true }).notNull().defaultNow(),
    embedding: vector('embedding', { dimensions: 1536 }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_knowledge_items_source').on(table.sourceType, table.sourceId)],
);

export const simulationState = pgTable('simulation_state', {
  id: text('id').primaryKey(),
  offsetHours: integer('offset_hours').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const feedback = pgTable(
  'feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    decisionId: uuid('decision_id').references(() => decisions.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull(),
    correction: text('correction'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_feedback_case_created').on(table.caseId, table.createdAt)],
);
