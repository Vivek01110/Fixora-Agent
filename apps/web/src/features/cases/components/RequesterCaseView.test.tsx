import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '@/app/App';

function renderAtCase(caseId: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/cases/${caseId}`]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function buildCasePayload(caseId: string, state: 'triage' | 'in_delivery') {
  const now = '2026-12-13T07:10:00.000Z';
  return {
    case: {
      id: caseId, caseNumber: 'RES-8001', title: 'Dashboard totals double counted',
      description: 'Daily collections show double amounts after retries.', state, priority: 'high',
      requesterId: '22222222-2222-4222-8222-222222222222', requesterName: 'Riley Requester',
      assigneeId: null, createdAt: now, updatedAt: now,
    },
    allowedTransitions: ['investigating', 'escalated'],
    timeline: [],
    caseFile: {
      caseId, title: 'Dashboard totals double counted',
      description: 'Daily collections show double amounts after retries.', state,
      facts: [{ id: 'cccccccc-cccc-4ccc-8ccc-000000000001', factKey: 'scope', value: 'Retry rows', source: 'requester', confidence: 0.95 }],
      openQuestions: [{ id: 'cccccccc-cccc-4ccc-8ccc-000000000002', question: 'Does this happen only when a borrower retries a failed payment?', status: 'open', answer: null }],
      hypotheses: [], decisions: [], evidence: [], recentMessages: [], totalMessageCount: 1,
    },
    classifications: [{
      id: 'dddddddd-dddd-4ddd-8ddd-000000000001', category: 'bug', rationale: 'Payment retry records summed into settled total.',
      evidenceIds: [], confidence: 0.91, whatWouldChangeDecision: 'Config override enabling dual ledger mode.',
      isCurrent: true, supersedesId: null, createdBy: 'agent', createdAt: now,
    }],
    messages: [{
      id: 'eeeeeeee-eeee-4eee-8eee-000000000001', senderRole: 'agent',
      content: 'Could you confirm whether this happens after retrying failed payments?',
      suggestedReplies: ['Yes, it only doubles when a borrower retries after a failure.', 'No, it also doubles on first-time payments today.'],
      createdAt: now,
    }],
    toolCalls: [], prdVersions: [], conflicts: [], approvals: [], tickets: [], followUps: [], notifications: [], duplicateLink: null,
    proposals: [{
      id: 'ffffffff-ffff-4fff-8fff-000000000001', caseId, faultFilePath: 'src/services/dashboard.service.ts',
      faultSummary: 'Aggregation sums retry rows alongside settled rows.',
      proposedSolution: 'Deduplicate settled payment records by transaction_reference.',
      proposedCode: 'export function getDailyTotals() { return { settled: 1 }; }',
      unifiedDiff: '--- a/src/services/dashboard.service.ts\n+++ b/src/services/dashboard.service.ts',
      riskAssessment: 'Low risk localized query change.', testOutput: 'All 12 tests passed', testsPassed: true,
      status: 'proposed', prNumber: null, prUrl: null, createdAt: now,
    }],
  };
}

describe('Phase 8 Role-Specific Case UX', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows requester follow-up questions with clickable suggested replies and hides internal classification/tools', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000009';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(JSON.stringify({
          user: { id: '22222222-2222-4222-8222-222222222222', email: 'requester@resolveai.local', name: 'Riley Requester', role: 'requester', isActive: true, createdAt: '2026-12-13T07:00:00.000Z' },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.endsWith(`/api/v1/cases/${caseId}/messages`)) {
        return new Promise((resolve) =>
          setTimeout(
            () => resolve(new Response(JSON.stringify({ message: { id: '99999999-9999-4999-8999-000000000001' } }), { status: 201, headers: { 'Content-Type': 'application/json' } })),
            30,
          ),
        );
      }
      return new Response(JSON.stringify(buildCasePayload(caseId, 'triage')), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    renderAtCase(caseId);
    await waitFor(() => expect(screen.getByText('Follow-Up Questions From ResolveAI')).toBeInTheDocument());
    expect(screen.getByText('Does this happen only when a borrower retries a failed payment?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yes, it only doubles when a borrower retries after a failure.' }));
    expect((screen.getByLabelText('Your Reply') as HTMLTextAreaElement).value).toBe('Yes, it only doubles when a borrower retries after a failure.');
    expect(screen.queryByText('Classification')).not.toBeInTheDocument();
    expect(screen.queryByText('Tool-Call Gateway Log')).not.toBeInTheDocument();
    expect(screen.queryByText('Code Fault Diagnosis & Proposed Solution')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Send Reply' }));
    await waitFor(() =>
      expect(screen.getByText('ResolveAI is analyzing your update and preparing the next response...')).toBeInTheDocument(),
    );
  });

  it('shows engineer fault diagnosis, file path, proposed code editor, and submits tiny edits', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010';
    let appliedPayload: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(JSON.stringify({
          user: { id: '11111111-1111-4111-8111-111111111111', email: 'engineer@resolveai.local', name: 'Eli Engineer', role: 'engineer', isActive: true, createdAt: '2026-12-13T07:00:00.000Z' },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.endsWith(`/api/v1/cases/${caseId}/proposals/apply`)) {
        appliedPayload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({
          proposal: {
            id: 'ffffffff-ffff-4fff-8fff-000000000002', caseId, faultFilePath: 'src/services/dashboard.service.ts',
            faultSummary: 'Aggregation sums retry rows alongside settled rows.', proposedSolution: 'Updated filter guard.',
            proposedCode: String(appliedPayload.updatedContent ?? ''), unifiedDiff: '--- a/src/services/dashboard.service.ts',
            riskAssessment: null, testOutput: 'All 12 tests passed after edit', testsPassed: true,
            status: 'verified', prNumber: null, prUrl: null, createdAt: '2026-12-13T07:30:00.000Z',
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify(buildCasePayload(caseId, 'in_delivery')), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    renderAtCase(caseId);
    await waitFor(() => expect(screen.getByText('Code Fault Diagnosis & Proposed Solution')).toBeInTheDocument());
    expect(screen.getByTestId('fault-file-path')).toHaveTextContent('src/services/dashboard.service.ts');
    expect(screen.getByText('Deduplicate settled payment records by transaction_reference.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Proposed File Content'), {
      target: { value: 'export function getDailyTotals() { return { settled: 2 }; }' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply Edit & Run Isolated Tests' }));

    await waitFor(() => expect(screen.getByText('Patch saved and isolated test suite passed.')).toBeInTheDocument());
    expect(appliedPayload).toEqual({
      targetFile: 'src/services/dashboard.service.ts',
      updatedContent: 'export function getDailyTotals() { return { settled: 2 }; }',
    });
  });
});
