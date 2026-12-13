import { desc, eq } from 'drizzle-orm';
import type { InvestigationNextAction } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { approvals, auditEvents, decisions, hypotheses } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

export interface HypothesisUpsertInput {
  statement: string;
  status: 'proposed' | 'testing' | 'confirmed' | 'rejected';
  confidence: number;
  evidenceIds?: string[];
}

export interface RecordInvestigationConclusionInput {
  caseId: string;
  expectedBehavior: string;
  actualBehavior: string;
  rootCause: string;
  citedEvidenceIds: string[];
  confidence: number;
  nextAction: InvestigationNextAction;
  changeRequestSummary?: string;
  requestId?: string | null;
}

export class InvestigationRepository {
  constructor(private readonly db: DatabaseClient) {}

  async recordHypotheses(caseId: string, items: readonly HypothesisUpsertInput[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const item of items) {
        await tx.insert(hypotheses).values({
          caseId,
          statement: item.statement,
          status: item.status,
          confidence: item.confidence,
          evidenceIds: item.evidenceIds ?? [],
        });
      }
    });

    await notifyCaseUpdated(this.db, caseId);
  }

  async recordConclusion(input: RecordInvestigationConclusionInput): Promise<{ decisionId: string }> {
    const result = await this.db.transaction(async (tx) => {
      const [priorDecision] = await tx
        .select()
        .from(decisions)
        .where(eq(decisions.caseId, input.caseId))
        .orderBy(desc(decisions.createdAt))
        .limit(1);

      const [nextDecision] = await tx
        .insert(decisions)
        .values({
          caseId: input.caseId,
          decisionType: 'investigation_conclusion',
          title: `Investigation: ${input.nextAction}`,
          summary: input.rootCause,
          rationale: `Expected: ${input.expectedBehavior} | Actual: ${input.actualBehavior} | Confidence: ${input.confidence}`,
          evidenceIds: input.citedEvidenceIds,
          supersedesId: priorDecision?.id ?? null,
          decidedBy: null,
        })
        .returning({ id: decisions.id });

      if (!nextDecision) {
        throw new Error('Failed to record investigation conclusion decision');
      }

      if (input.nextAction === 'config_change_request') {
        await tx.insert(approvals).values({
          caseId: input.caseId,
          approvalType: 'compliance_config_change',
          targetType: 'decision',
          targetId: nextDecision.id,
          status: 'pending',
          requestedBy: 'agent',
          comment:
            input.changeRequestSummary ??
            'Compliance rule change request requires explicit approver authorization.',
        });
      }

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: null,
        actorRole: 'agent',
        eventType: 'investigation.concluded',
        entityType: 'decision',
        entityId: nextDecision.id,
        payload: {
          nextAction: input.nextAction,
          confidence: input.confidence,
          evidenceCount: input.citedEvidenceIds.length,
        },
        requestId: input.requestId ?? null,
      });

      return { decisionId: nextDecision.id };
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return result;
  }
}
