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
import { cases, users } from './core.js';
import { hypothesisStatusEnum } from './enums.js';

export const hypotheses = pgTable(
  'hypotheses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    statement: text('statement').notNull(),
    status: hypothesisStatusEnum('status').notNull().default('proposed'),
    confidence: real('confidence').notNull().default(0.5),
    evidenceIds: jsonb('evidence_ids').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_hypotheses_case').on(table.caseId)],
);

export const evidence = pgTable(
  'evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    sourceType: text('source_type').notNull(),
    sourceRef: text('source_ref').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    content: text('content').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    collectedBy: text('collected_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_evidence_case_created').on(table.caseId, table.createdAt)],
);

export const classifications = pgTable(
  'classifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    rationale: text('rationale').notNull(),
    evidenceIds: jsonb('evidence_ids').$type<string[]>().notNull().default([]),
    confidence: real('confidence').notNull().default(0.5),
    whatWouldChange: text('what_would_change').notNull().default(''),
    isCurrent: boolean('is_current').notNull().default(true),
    supersedesId: uuid('supersedes_id').references((): AnyPgColumn => classifications.id, {
      onDelete: 'restrict',
    }),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_classifications_case_created').on(table.caseId, table.createdAt)],
);

export const decisions = pgTable(
  'decisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    decisionType: text('decision_type').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    rationale: text('rationale').notNull(),
    evidenceIds: jsonb('evidence_ids').$type<string[]>().notNull().default([]),
    supersedesId: uuid('supersedes_id').references((): AnyPgColumn => decisions.id, {
      onDelete: 'restrict',
    }),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_decisions_case_created').on(table.caseId, table.createdAt)],
);
