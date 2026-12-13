import { asc, desc, eq } from 'drizzle-orm';
import {
  prdStructuredSchema,
  type PrdStructuredDocument,
  type PrdVersionRecord,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, decisions, prdVersions, requirements } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

export function computePrdDiff(
  previous: PrdStructuredDocument | null,
  next: PrdStructuredDocument,
): { summary: string; changedFields: string[] } {
  if (!previous) {
    return { summary: 'Initial PRD v1 baseline created.', changedFields: ['initial'] };
  }

  const fields = Object.keys(next) as Array<keyof PrdStructuredDocument>;
  const changedFields: string[] = [];

  for (const field of fields) {
    if (JSON.stringify(previous[field]) !== JSON.stringify(next[field])) {
      changedFields.push(String(field));
    }
  }

  return {
    summary:
      changedFields.length > 0
        ? `Updated sections: ${changedFields.join(', ')}`
        : 'No structural changes from prior version.',
    changedFields,
  };
}

function renderPrdMarkdown(prd: PrdStructuredDocument, version: number): string {
  return [
    `# ${prd.title} (v${version})`,
    '',
    `## Problem\n${prd.problem}`,
    `## Affected Users\n${prd.users.map((u) => `- ${u}`).join('\n')}`,
    `## Current Baseline & Impact\n- Baseline: ${prd.currentBaseline}\n- Expected Impact: ${prd.impactAndOutcome}`,
    `## Alternatives Considered\n${prd.alternatives.map((a) => `- **${a.title}** (${a.isAi ? 'AI' : 'Non-AI'}): ${a.description} — Trade-offs: ${a.tradeOffs}`).join('\n')}`,
    `## Requirements\n${prd.requirements.map((r) => `- **${r.title}**: ${r.description}`).join('\n')}`,
    `## Acceptance Criteria\n${prd.acceptanceCriteria.map((c) => `- ${c}`).join('\n')}`,
    `## Success Metrics\n${prd.successMetrics.map((m) => `- ${m.metric}: baseline=${m.baseline}, target=${m.target}`).join('\n')}`,
  ].join('\n\n');
}

export class PrdRepository {
  constructor(private readonly db: DatabaseClient) {}

  async savePrdVersion(input: {
    caseId: string;
    prd: PrdStructuredDocument;
    createdByUserId?: string | null;
    requestId?: string | null;
  }): Promise<PrdVersionRecord> {
    const saved = await this.db.transaction(async (tx) => {
      const [prior] = await tx
        .select()
        .from(prdVersions)
        .where(eq(prdVersions.caseId, input.caseId))
        .orderBy(desc(prdVersions.version))
        .limit(1);

      const priorStructured = prior
        ? prdStructuredSchema.safeParse(prior.structuredData).data ?? null
        : null;

      // Preserve prior agreed decisions unless explicitly superseded
      const mergedAgreed = Array.from(
        new Set([...(priorStructured?.agreedDecisions ?? []), ...input.prd.agreedDecisions]),
      );
      const nextPrd: PrdStructuredDocument = { ...input.prd, agreedDecisions: mergedAgreed };

      const nextVersion = (prior?.version ?? 0) + 1;
      const diff = computePrdDiff(priorStructured, nextPrd);
      const contentMd = renderPrdMarkdown(nextPrd, nextVersion);
      const metricLabels = nextPrd.successMetrics.map(
        (m) => `${m.metric} (baseline: ${m.baseline}, target: ${m.target})`,
      );

      const [inserted] = await tx
        .insert(prdVersions)
        .values({
          caseId: input.caseId,
          version: nextVersion,
          title: nextPrd.title,
          contentMd,
          structuredData: nextPrd as unknown as Record<string, unknown>,
          diffSummary: diff.summary,
          diffJson: { changedFields: diff.changedFields },
          acceptanceCriteria: nextPrd.acceptanceCriteria,
          successMetrics: metricLabels,
          status: 'draft',
          supersedesId: prior?.id ?? null,
          createdBy: input.createdByUserId ?? null,
        })
        .returning();

      if (!inserted) {
        throw new Error('Failed to save PRD version');
      }

      for (const req of nextPrd.requirements) {
        await tx.insert(requirements).values({
          caseId: input.caseId,
          title: req.title,
          description: req.description,
          acceptanceCriteria: req.acceptanceCriteria,
          priority: req.priority,
          status: 'proposed',
          createdBy: input.createdByUserId ?? null,
        });
      }

      const [priorDecision] = await tx
        .select()
        .from(decisions)
        .where(eq(decisions.caseId, input.caseId))
        .orderBy(desc(decisions.createdAt))
        .limit(1);

      await tx.insert(decisions).values({
        caseId: input.caseId,
        decisionType: 'prd_version',
        title: `PRD v${nextVersion}: ${nextPrd.title}`,
        summary: diff.summary,
        rationale: nextPrd.impactAndOutcome,
        evidenceIds: nextPrd.evidence,
        supersedesId: priorDecision?.id ?? null,
        decidedBy: input.createdByUserId ?? null,
      });

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: input.createdByUserId ?? null,
        actorRole: input.createdByUserId ? 'product_manager' : 'agent',
        eventType: 'prd.version_created',
        entityType: 'prd_version',
        entityId: inserted.id,
        payload: { version: nextVersion, diffSummary: diff.summary },
        requestId: input.requestId ?? null,
      });

      return {
        id: inserted.id,
        version: inserted.version,
        title: inserted.title,
        contentMd: inserted.contentMd,
        structuredData: nextPrd,
        diffSummary: inserted.diffSummary,
        acceptanceCriteria: inserted.acceptanceCriteria,
        successMetrics: inserted.successMetrics,
        status: inserted.status,
        supersedesId: inserted.supersedesId,
        createdAt: inserted.createdAt.toISOString(),
      };
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return saved;
  }

  async listPrdVersions(caseId: string): Promise<PrdVersionRecord[]> {
    const rows = await this.db
      .select()
      .from(prdVersions)
      .where(eq(prdVersions.caseId, caseId))
      .orderBy(asc(prdVersions.version));

    return rows.map((row) => ({
      id: row.id,
      version: row.version,
      title: row.title,
      contentMd: row.contentMd,
      structuredData: prdStructuredSchema.parse(row.structuredData),
      diffSummary: row.diffSummary,
      acceptanceCriteria: row.acceptanceCriteria,
      successMetrics: row.successMetrics,
      status: row.status,
      supersedesId: row.supersedesId,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
