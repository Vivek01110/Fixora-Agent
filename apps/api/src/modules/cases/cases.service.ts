import {
  ForbiddenError,
  getAllowedNextStates,
  hasPermission,
  NotFoundError,
  type AddCaseEvidenceRequest,
  type CaseClassification,
  type CaseDetailResponse,
  type CaseFileSummary,
  type CasePriority,
  type CaseState,
  type CaseSummary,
  type ClassificationRecord,
  type CreateCaseRequest,
  type OverrideClassificationRequest,
  type PostCaseMessageRequest,
  type RunCaseAgentPayload,
  type TimelineItem,
  type TransitionCaseRequest,
  type UserRole,
} from '@resolveai/shared';
import type { AuthenticatedActor } from '../../middleware/auth.js';
import { caseDetailResponseSchema, caseListResponseSchema, caseSummarySchema } from './cases.schema.js';

export interface CasesStore {
  createWithAudit: (input: {
    title: string;
    description: string;
    priority: CasePriority;
    requesterId: string;
    requesterRole: UserRole;
    requestId?: string | null;
  }) => Promise<CaseSummary>;
  listVisible: (filter: { requesterId?: string }) => Promise<CaseSummary[]>;
  findById: (caseId: string) => Promise<CaseSummary | null>;
  transitionWithAudit: (input: {
    caseId: string;
    toState: CaseState;
    actorId: string;
    actorRole: UserRole;
    reason?: string;
    requestId?: string | null;
  }) => Promise<CaseSummary>;
  getTimeline: (caseId: string) => Promise<TimelineItem[]>;
}

export interface CaseAgentArtifactsStore {
  buildCaseFile: (caseId: string) => Promise<CaseFileSummary>;
  listAllMessages: (caseId: string) => Promise<CaseDetailResponse['messages']>;
  listClassifications: (caseId: string) => Promise<ClassificationRecord[]>;
  appendMessage: (input: {
    caseId: string;
    senderId: string;
    senderRole: string;
    content: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  addEvidence: (input: {
    caseId: string;
    sourceType: string;
    sourceRef: string;
    title: string;
    summary: string;
    content: string;
    collectedBy: string;
    actorId: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  recordClassification: (input: {
    caseId: string;
    category: CaseClassification;
    rationale: string;
    evidenceIds: string[];
    confidence: number;
    whatWouldChangeDecision: string;
    createdBy: string;
    actorId: string;
    requestId?: string | null;
    overrideFeedback?: { userId: string; actorRole: UserRole; reason: string };
  }) => Promise<{ id: string }>;
}

export type EnqueueCaseAgentFn = (payload: RunCaseAgentPayload) => Promise<void>;

function buildEmptyCaseFile(found: CaseSummary): CaseFileSummary {
  return {
    caseId: found.id,
    title: found.title,
    description: found.description,
    state: found.state,
    facts: [],
    openQuestions: [],
    hypotheses: [],
    decisions: [],
    evidence: [],
    recentMessages: [],
    totalMessageCount: 0,
  };
}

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
    const [timeline, caseFile, classifications, messages] = await Promise.all([
      this.casesStore.getTimeline(caseId),
      this.artifactsStore
        ? this.artifactsStore.buildCaseFile(caseId)
        : Promise.resolve(buildEmptyCaseFile(found)),
      this.artifactsStore ? this.artifactsStore.listClassifications(caseId) : Promise.resolve([]),
      this.artifactsStore ? this.artifactsStore.listAllMessages(caseId) : Promise.resolve([]),
    ]);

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
