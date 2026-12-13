import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type {
  ApprovalRecord,
  EngineeringTicketRecord,
  PrdVersionRecord,
  StakeholderConflictRecord,
} from '@resolveai/shared';
import { ConflictsAndApprovalsPanel } from './ConflictsAndApprovalsPanel';
import { PrdPanel } from './PrdPanel';

describe('Phase 6 PRD, Conflicts, Approvals, and Tickets UI', () => {
  it('renders PRD structured baseline, alternatives, side-by-side conflicts blocking approval, and tickets', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const prdVersions: PrdVersionRecord[] = [
      {
        id: '12121212-1212-4121-8121-000000000001',
        version: 1,
        title: 'Reduce Agent Wrap-Up Time',
        contentMd: '# PRD',
        structuredData: {
          title: 'Reduce Agent Wrap-Up Time',
          problem: 'Agents spend 265s manually wrapping up calls.',
          users: ['Recovery Call Agents'],
          currentBaseline: '265s',
          impactAndOutcome: 'Increase daily call throughput.',
          evidence: [],
          goals: ['Reduce manual wrap-up friction'],
          nonGoals: ['Auto-waivers'],
          challengedAssumptions: ['Template fixes may solve half the delay without AI'],
          existingCapabilities: ['call_logs'],
          alternatives: [
            {
              title: 'Disposition Templates (Non-AI)',
              description: 'Preset wrap-up shortcuts',
              isAi: false,
              tradeOffs: 'Manual notes remain',
            },
          ],
          requirements: [
            {
              title: 'Disposition Presets',
              description: 'One-click wrap-up codes',
              acceptanceCriteria: ['Saves to call_logs'],
              priority: 'high',
            },
          ],
          edgeCases: ['Untrusted borrower notes'],
          dependencies: ['dialer'],
          openQuestions: [],
          acceptanceCriteria: ['Agents confirm disposition before saving'],
          successMetrics: [{ metric: 'avg wrap_up_seconds', baseline: '265s', target: 'unknown' }],
          agreedDecisions: ['Agent confirmation mandatory'],
        },
        diffSummary: 'Initial PRD v1 baseline created.',
        acceptanceCriteria: ['Agents confirm disposition before saving'],
        successMetrics: ['avg wrap_up_seconds (baseline: 265s, target: unknown)'],
        status: 'draft',
        supersedesId: null,
        createdAt: '2026-12-13T07:12:00.000Z',
      },
    ];
    const conflicts: StakeholderConflictRecord[] = [
      {
        id: '13131313-1313-4131-8131-000000000001',
        topic: 'Daily Collections reporting scope',
        stakeholderAName: 'Finance Lead',
        stakeholderARole: 'approver',
        recordedAAt: '2026-12-10',
        statementA: 'Count only cleared net settled payments.',
        stakeholderBName: 'Ops Manager',
        stakeholderBRole: 'product_manager',
        recordedBAt: '2026-12-11',
        statementB: 'Count all gross collection attempts.',
        decisionOwnerRole: 'approver',
        status: 'open',
        resolutionOutcome: null,
        resolvedAt: null,
        createdAt: '2026-12-13T07:13:00.000Z',
      },
    ];
    const approvals: ApprovalRecord[] = [
      {
        id: '14141414-1414-4141-8141-000000000001',
        approvalType: 'prd_approval',
        targetType: 'prd_version',
        targetId: prdVersions[0]!.id,
        status: 'pending',
        requestedBy: 'agent',
        comment: null,
        createdAt: '2026-12-13T07:14:00.000Z',
        decidedAt: null,
      },
    ];
    const tickets: EngineeringTicketRecord[] = [
      {
        id: '15151515-1515-4151-8151-000000000001',
        externalId: null,
        externalUrl: null,
        title: 'Implement dual-metric report endpoint',
        description: 'Expose net and gross fields',
        status: 'open',
        acceptanceCriteria: ['Both metrics validated by Zod'],
        dependsOnTicketIds: [],
        approvalId: approvals[0]!.id,
        createdAt: '2026-12-13T07:15:00.000Z',
      },
    ];

    render(
      <QueryClientProvider client={qc}>
        <PrdPanel prdVersions={prdVersions} />
        <ConflictsAndApprovalsPanel
          caseId="aaaaaaaa-aaaa-4aaa-8aaa-000000000001"
          canResolveConflict={true}
          canApprove={true}
          conflicts={conflicts}
          approvals={approvals}
          tickets={tickets}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Reduce Agent Wrap-Up Time')).toBeInTheDocument();
    expect(screen.getByText('Disposition Templates (Non-AI)')).toBeInTheDocument();
    expect(screen.getByText('Count only cleared net settled payments.')).toBeInTheDocument();
    expect(screen.getByText('Count all gross collection attempts.')).toBeInTheDocument();
    expect(screen.getByText(/Approval is blocked until all open stakeholder conflicts are resolved/i)).toBeInTheDocument();
    expect(screen.getByText('Implement dual-metric report endpoint')).toBeInTheDocument();
  });
});
