import {
  ForbiddenError,
  getAllowedNextStates,
  hasPermission,
  NotFoundError,
  type CaseDetailResponse,
  type CasePriority,
  type CaseState,
  type CaseSummary,
  type CreateCaseRequest,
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

export class CasesService {
  constructor(private readonly casesStore: CasesStore) {}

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
    return caseSummarySchema.parse(created);
  }

  async listCases(actor: AuthenticatedActor): Promise<{ cases: CaseSummary[] }> {
    const canReadAll = hasPermission(actor.role, 'cases:read_all');
    const rows = await this.casesStore.listVisible(canReadAll ? {} : { requesterId: actor.userId });
    return caseListResponseSchema.parse({ cases: rows });
  }

  async getCaseDetail(actor: AuthenticatedActor, caseId: string): Promise<CaseDetailResponse> {
    const found = await this.casesStore.findById(caseId);
    if (!found) {
      throw new NotFoundError('Case not found');
    }

    const canReadAll = hasPermission(actor.role, 'cases:read_all');
    if (!canReadAll && found.requesterId !== actor.userId) {
      throw new ForbiddenError('Requesters can only view their own cases');
    }

    const timeline = await this.casesStore.getTimeline(caseId);
    const allowedTransitions = hasPermission(actor.role, 'cases:transition')
      ? [...getAllowedNextStates(found.state)]
      : [];

    return caseDetailResponseSchema.parse({
      case: found,
      allowedTransitions,
      timeline,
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
}
