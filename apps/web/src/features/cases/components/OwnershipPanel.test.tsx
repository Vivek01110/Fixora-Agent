import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OwnershipPanel } from './OwnershipPanel';

describe('Phase 7 Ownership, Verification, Duplicate Unlink, and Demo Clock UI', () => {
  it('renders duplicate unlink, requester verify/reopen controls, blocked ticket status, follow-ups, notifications, and demo clock controls', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ offsetHours: 24, simulatedNow: '2026-12-14T10:00:00.000Z' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <OwnershipPanel
          caseId="11111111-1111-4111-8111-000000000001"
          caseState="verifying"
          caseTitle="Payment retry bug"
          duplicateLink={{
            canonicalCaseId: '22222222-2222-4222-8222-000000000001',
            canonicalCaseNumber: 'RES-9001',
            canonicalTitle: 'Original retry bug',
            matchingEvidence: ['Matched payment retry counter'],
          }}
          followUps={[
            {
              id: '33333333-3333-4333-8333-000000000001',
              caseId: '11111111-1111-4111-8111-000000000001',
              followUpType: 'stale_approval',
              targetRole: 'approver',
              targetUserId: null,
              channel: 'in_app',
              prompt: 'Pending PRD approval reminder',
              status: 'pending',
              attemptCount: 1,
              maxAttempts: 2,
              dueAt: null,
              escalatedAt: null,
              createdAt: '2026-12-13T10:00:00.000Z',
            },
          ]}
          notifications={[
            {
              id: '44444444-4444-4444-8444-000000000001',
              caseId: '11111111-1111-4111-8111-000000000001',
              userId: null,
              targetRole: 'requester',
              notificationType: 'verification_request',
              title: 'Please verify delivery',
              body: 'Check dashboard totals.',
              isRead: false,
              createdAt: '2026-12-13T10:00:00.000Z',
            },
          ]}
          tickets={[
            {
              id: '55555555-5555-4555-8555-000000000001',
              externalId: null,
              externalUrl: null,
              title: 'Fix retry dedupe',
              description: 'Deduplicate failed retries',
              status: 'blocked',
              acceptanceCriteria: ['Counts cleared once'],
              dependsOnTicketIds: [],
              approvalId: null,
              blockerReason: 'Awaiting DB index lock',
              createdAt: '2026-12-13T09:00:00.000Z',
            },
          ]}
          canEdit={true}
          canConfirmVerification={true}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Duplicate Link \(RES-9001\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unlink Duplicate' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Resolution (Close)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verification Failed (Reopen)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Advance +24h' })).toBeInTheDocument();
    expect(screen.getByText(/Blocker: Awaiting DB index lock/)).toBeInTheDocument();
    expect(screen.getByText(/Please verify delivery/)).toBeInTheDocument();
  });
});
