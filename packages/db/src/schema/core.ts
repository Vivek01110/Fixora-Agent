import {
  type AnyPgColumn,
  boolean,
  index,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { casePriorityEnum, caseStateEnum, questionStatusEnum, userRoleEnum } from './enums.js';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: userRoleEnum('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cases = pgTable(
  'cases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseNumber: text('case_number').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    state: caseStateEnum('state').notNull().default('intake'),
    priority: casePriorityEnum('priority').notNull().default('medium'),
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    duplicateOfCaseId: uuid('duplicate_of_case_id').references((): AnyPgColumn => cases.id, {
      onDelete: 'set null',
    }),
    duplicateMatchEvidence: jsonb('duplicate_match_evidence')
      .$type<string[]>()
      .notNull()
      .default([]),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_cases_requester_state').on(table.requesterId, table.state),
    index('idx_cases_state_created').on(table.state, table.createdAt),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id').references(() => users.id, { onDelete: 'set null' }),
    senderRole: text('sender_role').notNull(),
    content: text('content').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_messages_case_created').on(table.caseId, table.createdAt)],
);

export const caseFacts = pgTable(
  'case_facts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    factKey: text('fact_key').notNull(),
    value: text('value').notNull(),
    source: text('source').notNull(),
    confidence: real('confidence').notNull().default(1),
    status: text('status').notNull().default('active'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_case_facts_case_key').on(table.caseId, table.factKey)],
);

export const openQuestions = pgTable(
  'open_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    askedBy: text('asked_by').notNull(),
    answeredBy: uuid('answered_by').references(() => users.id, { onDelete: 'set null' }),
    answer: text('answer'),
    status: questionStatusEnum('status').notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (table) => [index('idx_open_questions_case_status').on(table.caseId, table.status)],
);
