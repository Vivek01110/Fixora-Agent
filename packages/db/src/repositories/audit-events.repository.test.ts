import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AuditEventsRepository } from './audit-events.repository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(__dirname, '../migrations/0001_phase1_core_schema.sql');

const REQUIRED_TABLES = [
  'users',
  'cases',
  'messages',
  'case_facts',
  'open_questions',
  'hypotheses',
  'evidence',
  'classifications',
  'decisions',
  'requirements',
  'prd_versions',
  'approvals',
  'tickets',
  'ticket_dependencies',
  'follow_ups',
  'tool_calls',
  'audit_events',
  'knowledge_items',
  'feedback',
];

describe('audit_events append-only guarantees and migration schema', () => {
  it('exposes only append and read methods on AuditEventsRepository', () => {
    const methodNames = Object.getOwnPropertyNames(AuditEventsRepository.prototype).filter(
      (name) => name !== 'constructor',
    );

    expect(methodNames.sort()).toEqual(['append', 'listByCaseId']);
    expect(methodNames.some((m) => m.includes('update') || m.includes('delete'))).toBe(false);
  });

  it('creates all 19 tables and immutability triggers in migration SQL', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    for (const tableName of REQUIRED_TABLES) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName}\\b`));
    }

    expect(sql).toContain('embedding vector(1536)');
    expect(sql).toContain('CREATE TRIGGER trg_audit_events_immutable');
    expect(sql).toContain('BEFORE UPDATE OR DELETE ON audit_events');
    expect(sql).toContain('CREATE TRIGGER trg_decisions_immutable');
    expect(sql).toContain('BEFORE UPDATE OR DELETE ON decisions');
  });
});
