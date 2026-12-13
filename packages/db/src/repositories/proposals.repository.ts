import { desc, eq } from 'drizzle-orm';
import type { BugProposalRecord, UserRole } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, caseProposals } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

function mapProposalRow(r: typeof caseProposals.$inferSelect): BugProposalRecord {
  return {
    id: r.id,
    caseId: r.caseId,
    faultFilePath: r.faultFilePath,
    faultSummary: r.faultSummary,
    proposedSolution: r.proposedSolution,
    proposedCode: r.proposedCode,
    unifiedDiff: r.unifiedDiff,
    riskAssessment: r.riskAssessment,
    testOutput: r.testOutput,
    testsPassed: r.testsPassed,
    status: (r.status as BugProposalRecord['status']) ?? 'proposed',
    prNumber: r.prNumber,
    prUrl: r.prUrl,
    createdAt: r.createdAt.toISOString(),
  };
}

export class ProposalsRepository {
  constructor(private readonly db: DatabaseClient) {}

  async saveProposal(input: {
    caseId: string;
    faultFilePath?: string | null;
    faultSummary: string;
    proposedSolution: string;
    proposedCode?: string | null;
    unifiedDiff?: string | null;
    riskAssessment?: string | null;
    testOutput?: string | null;
    testsPassed?: boolean;
    status?: BugProposalRecord['status'];
    prNumber?: number | null;
    prUrl?: string | null;
    actorId?: string | null;
    actorRole?: UserRole | 'agent';
    requestId?: string | null;
  }): Promise<BugProposalRecord> {
    const created = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(caseProposals)
        .values({
          caseId: input.caseId,
          faultFilePath: input.faultFilePath ?? null,
          faultSummary: input.faultSummary,
          proposedSolution: input.proposedSolution,
          proposedCode: input.proposedCode ?? null,
          unifiedDiff: input.unifiedDiff ?? null,
          riskAssessment: input.riskAssessment ?? null,
          testOutput: input.testOutput ?? null,
          testsPassed: input.testsPassed ?? false,
          status: input.status ?? 'proposed',
          prNumber: input.prNumber ?? null,
          prUrl: input.prUrl ?? null,
          editedBy: input.actorId ?? null,
        })
        .returning();

      if (!row) throw new Error('Failed to insert case proposal');

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: input.actorId ?? null,
        actorRole: input.actorRole ?? 'agent',
        eventType: input.status === 'edited' ? 'proposal.edited_by_engineer' : 'proposal.recorded',
        entityType: 'proposal',
        entityId: row.id,
        payload: {
          faultFilePath: row.faultFilePath,
          status: row.status,
          testsPassed: row.testsPassed,
        },
        requestId: input.requestId ?? null,
      });

      return row;
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return mapProposalRow(created);
  }

  async listProposals(caseId: string): Promise<BugProposalRecord[]> {
    const rows = await this.db
      .select()
      .from(caseProposals)
      .where(eq(caseProposals.caseId, caseId))
      .orderBy(desc(caseProposals.createdAt));
    return rows.map(mapProposalRow);
  }
}
