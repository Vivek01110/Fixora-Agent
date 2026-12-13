import {
  ForbiddenError,
  hasPermission,
  type ApprovalDecisionRequest,
  type ApprovalRecord,
  type ResolveConflictRequest,
} from '@resolveai/shared';
import type { AuthenticatedActor } from '../../middleware/auth.js';
import type { CasesService } from './cases.service.js';
import type { CaseAgentArtifactsStore, EnqueueCaseAgentFn } from './cases.types.js';

export class CasesPmService {
  constructor(
    private readonly casesService: CasesService,
    private readonly artifactsStore?: CaseAgentArtifactsStore,
    private readonly enqueueCaseAgent?: EnqueueCaseAgentFn,
  ) {}

  async resolveConflict(
    actor: AuthenticatedActor,
    caseId: string,
    conflictId: string,
    input: ResolveConflictRequest,
    requestId: string,
  ): Promise<void> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role cannot resolve stakeholder conflicts');
    }
    const found = await this.casesService.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore?.resolveConflict) {
      throw new Error('Conflict resolution store not configured');
    }

    await this.artifactsStore.resolveConflict({
      caseId,
      conflictId,
      resolutionOutcome: input.resolutionOutcome,
      actorId: actor.userId,
      actorRole: actor.role,
      requestId,
    });

    const openCount = (await this.artifactsStore.countOpenConflicts?.(caseId)) ?? 0;
    if (openCount === 0 && found.state === 'specifying') {
      await this.enqueueCaseAgent?.({ caseId, trigger: 'specify', requestId });
    }
  }

  async decideApproval(
    actor: AuthenticatedActor,
    caseId: string,
    approvalId: string,
    input: ApprovalDecisionRequest,
    requestId: string,
  ): Promise<ApprovalRecord> {
    if (!hasPermission(actor.role, 'approvals:decide')) {
      throw new ForbiddenError('Missing approvals:decide permission');
    }
    await this.casesService.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore?.decideApproval) {
      throw new Error('Approvals store not configured');
    }

    const updated = await this.artifactsStore.decideApproval({
      caseId,
      approvalId,
      action: input.action,
      comment: input.comment,
      actorId: actor.userId,
      actorRole: actor.role,
      requestId,
    });

    await this.enqueueCaseAgent?.({
      caseId,
      trigger: 'resume',
      approvalResume: {
        approvalId,
        action: input.action,
        comment: input.comment,
        decidedBy: actor.userId,
      },
      requestId,
    });

    return updated;
  }
}
