import {
  ForbiddenError,
  hasPermission,
  type ApplyProposalEditRequest,
  type BugProposalRecord,
  type CaseSummary,
  type ConfirmVerificationRequest,
  type EngineeringTicketRecord,
  type RunCaseAgentPayload,
  type UnlinkDuplicateRequest,
  type UpdateTicketStatusRequest,
} from '@resolveai/shared';
import type { AuthenticatedActor } from '../../middleware/auth.js';
import type { CasesService } from './cases.service.js';
import type { CaseAgentArtifactsStore, EnqueueCaseAgentFn } from './cases.types.js';

export class CasesOwnershipService {
  constructor(
    private readonly casesService: CasesService,
    private readonly artifactsStore?: CaseAgentArtifactsStore,
    private readonly enqueueCaseAgent?: EnqueueCaseAgentFn,
  ) {}

  async updateTicketStatus(
    actor: AuthenticatedActor,
    caseId: string,
    ticketId: string,
    input: UpdateTicketStatusRequest,
    requestId: string,
  ): Promise<EngineeringTicketRecord> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role is not permitted to update ticket statuses');
    }
    await this.casesService.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore?.updateTicketStatus) {
      throw new Error('Ticket updates not configured');
    }
    const updated = await this.artifactsStore.updateTicketStatus({
      caseId,
      ticketId,
      status: input.status,
      blockerReason: input.blockerReason,
      assignee: input.assignee,
      actorId: actor.userId,
      actorRole: actor.role,
      requestId,
    });

    if (input.status === 'done' && this.artifactsStore.listEngineeringTickets) {
      const all = await this.artifactsStore.listEngineeringTickets(caseId);
      if (all.length > 0 && all.every((t) => t.status === 'done')) {
        await this.enqueueCaseAgent?.({ caseId, trigger: 'verify', requestId });
      }
    }
    return updated;
  }

  async unlinkDuplicate(
    actor: AuthenticatedActor,
    caseId: string,
    input: UnlinkDuplicateRequest,
    requestId: string,
  ): Promise<void> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role is not permitted to unlink duplicates');
    }
    await this.casesService.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore?.unlinkDuplicate) {
      throw new Error('Duplicate unlinking not configured');
    }
    await this.artifactsStore.unlinkDuplicate({
      caseId,
      actorId: actor.userId,
      actorRole: actor.role,
      reason: input.reason,
      requestId,
    });
    await this.enqueueCaseAgent?.({ caseId, trigger: 'evidence', requestId });
  }

  async confirmVerification(
    actor: AuthenticatedActor,
    caseId: string,
    input: ConfirmVerificationRequest,
    requestId: string,
  ): Promise<CaseSummary> {
    const found = await this.casesService.assertCaseAccess(actor, caseId);
    const isRequester = found.requesterId === actor.userId;
    if (!isRequester && !hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Only the requester or authorized staff can confirm verification');
    }
    if (!this.artifactsStore?.confirmOrReopenCase) {
      throw new Error('Verification confirmation not configured');
    }
    const updated = await this.artifactsStore.confirmOrReopenCase({
      caseId,
      confirmed: input.confirmed,
      comment: input.comment,
      actorId: actor.userId,
      actorRole: actor.role,
      requestId,
    });
    if (!input.confirmed) {
      await this.enqueueCaseAgent?.({ caseId, trigger: 'evidence', requestId });
    }
    return updated;
  }

  async runAgentTrigger(
    actor: AuthenticatedActor,
    caseId: string,
    trigger: RunCaseAgentPayload['trigger'],
    requestId: string,
  ): Promise<void> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role is not permitted to trigger agent workflows directly');
    }
    await this.casesService.assertCaseAccess(actor, caseId);
    await this.enqueueCaseAgent?.({ caseId, trigger, requestId });
  }

  /** Allows an engineer/staff user to tweak a proposed patch and verify it in isolation. */
  async applyProposalEdit(
    actor: AuthenticatedActor,
    caseId: string,
    input: ApplyProposalEditRequest,
    requestId: string,
  ): Promise<BugProposalRecord> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role is not permitted to apply code proposals');
    }
    const found = await this.casesService.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore?.applyProposalEdit) {
      throw new Error('Proposal editing not configured');
    }
    const existing = (await this.artifactsStore.listProposals?.(caseId)) ?? [];
    const faultSummary = existing[0]?.faultSummary ?? found.title;
    return this.artifactsStore.applyProposalEdit({
      caseId,
      caseTitle: found.title,
      faultSummary,
      payload: input,
      actorId: actor.userId,
      actorRole: actor.role,
      requestId,
    });
  }
}
