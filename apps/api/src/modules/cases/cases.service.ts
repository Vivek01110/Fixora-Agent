import {
  ForbiddenError,
  getAllowedNextStates,
  hasPermission,
  NotFoundError,
  type CaseDetailResponse,
  type CaseSummary,
  type CreateCaseRequest,
  type OverrideClassificationRequest,
  type PostCaseMessageRequest,
  type AddCaseEvidenceRequest,
  type TransitionCaseRequest,
} from '@resolveai/shared';
import type { AuthenticatedActor } from '../../middleware/auth.js';
import { caseDetailResponseSchema, caseListResponseSchema, caseSummarySchema } from './cases.schema.js';
import {
  buildEmptyCaseFile,
  type CaseAgentArtifactsStore,
  type CasesStore,
  type EnqueueCaseAgentFn,
} from './cases.types.js';

export type {
  CaseAgentArtifactsStore,
  CasesStore,
  EnqueueCaseAgentFn,
} from './cases.types.js';

export class CasesService {
  constructor(
    private readonly casesStore: CasesStore,
    private readonly artifactsStore?: CaseAgentArtifactsStore,
    private readonly enqueueCaseAgent?: EnqueueCaseAgentFn,
  ) {}

  async assertCaseAccess(actor: AuthenticatedActor, caseId: string): Promise<CaseSummary> {
    const found = await this.casesStore.findById(caseId);
    if (!found) {
      throw new NotFoundError('Case not found');
    }
    const canReadAll = hasPermission(actor.role, 'cases:read_all');
    if (!canReadAll && found.requesterId !== actor.userId) {
      throw new ForbiddenError('Requesters can only view their own cases');
    }
    return found;
  }

  async createCase(
    actor: AuthenticatedActor,
    input: CreateCaseRequest,
    requestId: string,
  ): Promise<CaseSummary> {
    const created = await this.casesStore.createWithAudit({
      title: input.title,
      description: input.description,
      priority: input.priority,
      requesterId: actor.userId,
      requesterName: actor.name,
      requesterRole: actor.role,
      requestId,
    });
    await this.enqueueCaseAgent?.({ caseId: created.id, trigger: 'created', requestId });
    return caseSummarySchema.parse(created);
  }

  async listCases(actor: AuthenticatedActor): Promise<{ cases: CaseSummary[] }> {
    const canReadAll = hasPermission(actor.role, 'cases:read_all');
    const rows = await this.casesStore.listVisible(canReadAll ? {} : { requesterId: actor.userId });
    return caseListResponseSchema.parse({ cases: rows });
  }

  async getCaseDetail(actor: AuthenticatedActor, caseId: string): Promise<CaseDetailResponse> {
    const found = await this.assertCaseAccess(actor, caseId);
    const isStaff = hasPermission(actor.role, 'cases:read_all');
    const [
      bundle,
      toolCalls,
      prdVersions,
      conflicts,
      approvals,
      tickets,
      followUps,
      notifications,
      duplicateLink,
      proposals,
    ] = await Promise.all([
      this.artifactsStore?.fetchCaseDetailBundle
        ? this.artifactsStore.fetchCaseDetailBundle(caseId)
        : Promise.all([
            this.casesStore.getTimeline(caseId),
            this.artifactsStore
              ? this.artifactsStore.buildCaseFile(caseId)
              : Promise.resolve(buildEmptyCaseFile(found)),
            this.artifactsStore ? this.artifactsStore.listClassifications(caseId) : Promise.resolve([]),
            this.artifactsStore ? this.artifactsStore.listAllMessages(caseId) : Promise.resolve([]),
          ]).then(([timeline, caseFile, classifications, messages]) => ({
            timeline,
            caseFile,
            classifications,
            messages,
          })),
      isStaff ? (this.artifactsStore?.listToolCalls?.(caseId) ?? Promise.resolve([])) : Promise.resolve([]),
      isStaff ? (this.artifactsStore?.listPrdVersions?.(caseId) ?? Promise.resolve([])) : Promise.resolve([]),
      isStaff ? (this.artifactsStore?.listConflicts?.(caseId) ?? Promise.resolve([])) : Promise.resolve([]),
      isStaff ? (this.artifactsStore?.listApprovals?.(caseId) ?? Promise.resolve([])) : Promise.resolve([]),
      isStaff ? (this.artifactsStore?.listEngineeringTickets?.(caseId) ?? Promise.resolve([])) : Promise.resolve([]),
      isStaff ? (this.artifactsStore?.listFollowUps?.(caseId) ?? Promise.resolve([])) : Promise.resolve([]),
      this.artifactsStore?.listNotificationsForCase?.(caseId) ?? Promise.resolve([]),
      isStaff ? (this.artifactsStore?.getDuplicateLink?.(caseId) ?? Promise.resolve(null)) : Promise.resolve(null),
      isStaff ? (this.artifactsStore?.listProposals?.(caseId) ?? Promise.resolve([])) : Promise.resolve([]),
    ]);

    const { timeline, caseFile, classifications, messages } = bundle;

    const allowedTransitions = hasPermission(actor.role, 'cases:transition')
      ? [...getAllowedNextStates(found.state)]
      : [];

    return caseDetailResponseSchema.parse({
      case: found,
      allowedTransitions,
      timeline,
      caseFile,
      classifications,
      messages,
      toolCalls,
      prdVersions,
      conflicts,
      approvals,
      tickets,
      followUps,
      notifications,
      duplicateLink,
      proposals,
    });
  }

  async transitionCase(
    actor: AuthenticatedActor,
    caseId: string,
    input: TransitionCaseRequest,
    requestId: string,
  ): Promise<CaseSummary> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role is not permitted to transition cases');
    }

    const updated = await this.casesStore.transitionWithAudit({
      caseId,
      toState: input.toState,
      actorId: actor.userId,
      actorRole: actor.role,
      reason: input.reason,
      requestId,
    });
    return caseSummarySchema.parse(updated);
  }

  async postMessage(
    actor: AuthenticatedActor,
    caseId: string,
    input: PostCaseMessageRequest,
    requestId: string,
  ): Promise<{ id: string }> {
    await this.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore) {
      throw new Error('Case artifacts store not configured');
    }
    const created = await this.artifactsStore.appendMessage({
      caseId,
      senderId: actor.userId,
      senderRole: actor.role,
      content: input.content,
      requestId,
    });
    await this.enqueueCaseAgent?.({ caseId, trigger: 'message', requestId });
    return created;
  }

  async addEvidence(
    actor: AuthenticatedActor,
    caseId: string,
    input: AddCaseEvidenceRequest,
    requestId: string,
  ): Promise<{ id: string }> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role is not permitted to add evidence');
    }
    await this.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore) {
      throw new Error('Case artifacts store not configured');
    }
    const created = await this.artifactsStore.addEvidence({
      caseId,
      sourceType: input.sourceType,
      sourceRef: input.sourceRef,
      title: input.title,
      summary: input.summary,
      content: input.content,
      collectedBy: actor.role,
      actorId: actor.userId,
      requestId,
    });
    await this.enqueueCaseAgent?.({ caseId, trigger: 'evidence', requestId });
    return created;
  }

  async overrideClassification(
    actor: AuthenticatedActor,
    caseId: string,
    input: OverrideClassificationRequest,
    requestId: string,
  ): Promise<{ id: string }> {
    if (!hasPermission(actor.role, 'cases:transition')) {
      throw new ForbiddenError('Role is not permitted to override classification');
    }
    await this.assertCaseAccess(actor, caseId);
    if (!this.artifactsStore) {
      throw new Error('Case artifacts store not configured');
    }
    return this.artifactsStore.recordClassification({
      caseId,
      category: input.category,
      rationale: `Human override by ${actor.role}: ${input.reason}`,
      evidenceIds: [],
      confidence: 1,
      whatWouldChangeDecision: 'Further authorized human override or contradictory evidence.',
      createdBy: actor.role,
      actorId: actor.userId,
      requestId,
      overrideFeedback: {
        userId: actor.userId,
        actorRole: actor.role,
        reason: input.reason,
      },
    });
  }
}
