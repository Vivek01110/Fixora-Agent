import { and, asc, eq } from 'drizzle-orm';
import { ConflictError, type EngineeringTicketRecord } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { approvals, auditEvents, ticketDependencies, tickets } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';
import { ConflictsRepository } from './conflicts.repository.js';

export class TicketsRepository {
  private readonly conflictsRepo: ConflictsRepository;

  constructor(private readonly db: DatabaseClient) {
    this.conflictsRepo = new ConflictsRepository(db);
  }

  async createApprovedEngineeringTickets(input: {
    caseId: string;
    approvalId: string;
    items: Array<{
      key: string;
      title: string;
      description: string;
      acceptanceCriteria: string[];
      dependsOnKeys: string[];
    }>;
    requestId?: string | null;
  }): Promise<EngineeringTicketRecord[]> {
    const openCount = await this.conflictsRepo.countOpenConflicts(input.caseId);
    if (openCount > 0) {
      throw new ConflictError('Cannot create tickets while stakeholder conflicts are open');
    }

    const created = await this.db.transaction(async (tx) => {
      const [approval] = await tx
        .select()
        .from(approvals)
        .where(and(eq(approvals.id, input.approvalId), eq(approvals.caseId, input.caseId)))
        .limit(1);

      if (!approval || approval.status !== 'approved') {
        throw new ConflictError('Engineering tickets require an approved PRD approval record');
      }

      const keyToId = new Map<string, string>();
      const out: EngineeringTicketRecord[] = [];

      for (const item of input.items) {
        const [ticketRow] = await tx
          .insert(tickets)
          .values({
            caseId: input.caseId,
            title: item.title,
            description: item.description,
            acceptanceCriteria: item.acceptanceCriteria,
            approvalId: input.approvalId,
            status: 'open',
          })
          .returning();

        if (!ticketRow) throw new Error('Failed to create engineering ticket');
        keyToId.set(item.key, ticketRow.id);
        out.push({
          id: ticketRow.id,
          externalId: ticketRow.externalId,
          externalUrl: ticketRow.externalUrl,
          title: ticketRow.title,
          description: ticketRow.description,
          status: ticketRow.status,
          acceptanceCriteria: ticketRow.acceptanceCriteria,
          dependsOnTicketIds: [],
          approvalId: ticketRow.approvalId,
          createdAt: ticketRow.createdAt.toISOString(),
        });
      }

      for (let i = 0; i < input.items.length; i += 1) {
        const item = input.items[i]!;
        const ticketOut = out[i]!;
        for (const depKey of item.dependsOnKeys) {
          const depId = keyToId.get(depKey);
          if (depId && depId !== ticketOut.id) {
            await tx.insert(ticketDependencies).values({
              ticketId: ticketOut.id,
              dependsOnTicketId: depId,
              dependencyType: 'blocks',
            });
            ticketOut.dependsOnTicketIds.push(depId);
          }
        }
      }

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: null,
        actorRole: 'agent',
        eventType: 'tickets.created_from_prd',
        entityType: 'approval',
        entityId: input.approvalId,
        payload: { ticketCount: out.length },
        requestId: input.requestId ?? null,
      });

      return out;
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return created;
  }

  async listEngineeringTickets(caseId: string): Promise<EngineeringTicketRecord[]> {
    const ticketRows = await this.db
      .select()
      .from(tickets)
      .where(eq(tickets.caseId, caseId))
      .orderBy(asc(tickets.createdAt));

    const depMap = new Map<string, string[]>();
    if (ticketRows.length > 0) {
      const deps = await this.db.select().from(ticketDependencies);
      for (const d of deps) {
        const list = depMap.get(d.ticketId) ?? [];
        list.push(d.dependsOnTicketId);
        depMap.set(d.ticketId, list);
      }
    }

    return ticketRows.map((t) => ({
      id: t.id,
      externalId: t.externalId,
      externalUrl: t.externalUrl,
      title: t.title,
      description: t.description,
      status: t.status,
      acceptanceCriteria: t.acceptanceCriteria,
      dependsOnTicketIds: depMap.get(t.id) ?? [],
      approvalId: t.approvalId,
      createdAt: t.createdAt.toISOString(),
    }));
  }
}
