import argon2 from 'argon2';
import { createLogger, dbEnvSchema, parseEnv, type UserRole } from '@resolveai/shared';
import { createDatabaseConnection } from '../client.js';
import { CasesRepository } from '../repositories/cases.repository.js';
import { KnowledgeRepository } from '../repositories/knowledge.repository.js';
import { UsersRepository } from '../repositories/users.repository.js';

interface SeedUserSpec {
  email: string;
  name: string;
  role: UserRole;
  password: string;
}

export const DEV_SEED_PASSWORD = 'ResolveAI!123';

export const SEED_USER_SPECS: readonly SeedUserSpec[] = [
  {
    email: 'requester@resolveai.local',
    name: 'Riley Requester',
    role: 'requester',
    password: DEV_SEED_PASSWORD,
  },
  {
    email: 'pm@resolveai.local',
    name: 'Priya Product',
    role: 'product_manager',
    password: DEV_SEED_PASSWORD,
  },
  {
    email: 'engineer@resolveai.local',
    name: 'Eli Engineer',
    role: 'engineer',
    password: DEV_SEED_PASSWORD,
  },
  {
    email: 'approver@resolveai.local',
    name: 'Ava Approver',
    role: 'approver',
    password: DEV_SEED_PASSWORD,
  },
  {
    email: 'admin@resolveai.local',
    name: 'Alex Admin',
    role: 'admin',
    password: DEV_SEED_PASSWORD,
  },
];

export async function runSeed(): Promise<void> {
  const env = parseEnv(dbEnvSchema);
  const logger = createLogger('db-seed', 'info');
  const connection = createDatabaseConnection(env.DATABASE_URL);

  try {
    const usersRepo = new UsersRepository(connection.db);
    const casesRepo = new CasesRepository(connection.db);

    const seededUsers = new Map<UserRole, string>();

    for (const spec of SEED_USER_SPECS) {
      const passwordHash = await argon2.hash(spec.password, { type: argon2.argon2id });
      const user = await usersRepo.createIfNotExists({
        email: spec.email,
        name: spec.name,
        passwordHash,
        role: spec.role,
      });
      seededUsers.set(spec.role, user.id);
      logger.info({ email: user.email, role: user.role }, 'seed_user_ready');
    }

    const requesterId = seededUsers.get('requester');
    if (requesterId) {
      const existingCases = await casesRepo.listVisible({ requesterId });
      if (existingCases.length === 0) {
        const firstCase = await casesRepo.createWithAudit({
          title: 'Collection dashboard numbers mismatch daily export',
          description:
            'Total collected amount on the ops dashboard differs from the finance CSV export by ~4% since Tuesday.',
          priority: 'high',
          requesterId,
          requesterRole: 'requester',
        });
        logger.info({ case_id: firstCase.id, case_number: firstCase.caseNumber }, 'seed_case_ready');
      }
    }

    const knowledgeRepo = new KnowledgeRepository(connection.db);
    const existingKnowledge = await knowledgeRepo.searchHybrid('calling window 7 PM compliance', 2);
    if (existingKnowledge.hits.length === 0) {
      await knowledgeRepo.upsertItem({
        sourceType: 'business_rule',
        sourceId: 'rule-calling-window',
        source: 'resolveai-sandbox/docs/business-rules.md',
        title: 'Recovery Calling Window Compliance Rule (8 AM - 7 PM IST)',
        content:
          'Automated recovery calling is strictly allowed between 08:00 and 19:00 IST. Blocking calls after 19:00 IST is an intentional compliance policy, whereas blocking calls before 19:00 IST due to UTC vs IST comparison is a timezone defect.',
        isApproved: true,
      });
      await knowledgeRepo.upsertItem({
        sourceType: 'product_doc',
        sourceId: 'doc-collections-dashboard',
        source: 'resolveai-sandbox/docs/collections-dashboard.md',
        title: 'Collection Dashboard & Finance Net Settled Reporting',
        content:
          'Collection dashboard counts cleared and net settled payments per IST business day. Retried failed attempts must never be double-counted.',
        isApproved: true,
      });
      logger.info('seed_knowledge_ready');
    }
  } finally {
    await connection.close();
  }
}

const isEntrypoint = process.argv[1]?.endsWith('seed/index.ts') || process.argv[1]?.endsWith('seed/index.js');
if (isEntrypoint) {
  runSeed().catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
}
