import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '@/app/App';

function renderAtRoute(route: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Phase 1 Web Login, Case List, and Case Detail Timeline', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders login page with seeded role account hints', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'No session', requestId: '1' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderAtRoute('/login');

    expect(screen.getByRole('heading', { name: /Sign in to ResolveAI/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
  });

  it('renders cases list for authenticated user', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              email: 'engineer@resolveai.local',
              name: 'Eli Engineer',
              role: 'engineer',
              isActive: true,
              createdAt: '2026-12-13T07:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          cases: [
            {
              id: caseId,
              caseNumber: 'RES-1001',
              title: 'WhatsApp delivery failing',
              description: 'Customers are not receiving OTP WhatsApp messages.',
              state: 'triage',
              priority: 'high',
              requesterId: '22222222-2222-4222-8222-222222222222',
              requesterName: 'Riley Requester',
              assigneeId: null,
              createdAt: '2026-12-13T07:10:00.000Z',
              updatedAt: '2026-12-13T07:10:00.000Z',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderAtRoute('/cases');

    await waitFor(() => {
      expect(screen.getByText('WhatsApp delivery failing')).toBeInTheDocument();
    });
    expect(screen.getByText('RES-1001')).toBeInTheDocument();
  });

  it('renders case detail page with allowed transitions and timeline', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              email: 'engineer@resolveai.local',
              name: 'Eli Engineer',
              role: 'engineer',
              isActive: true,
              createdAt: '2026-12-13T07:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          case: {
            id: caseId,
            caseNumber: 'RES-1001',
            title: 'WhatsApp delivery failing',
            description: 'Customers are not receiving OTP WhatsApp messages.',
            state: 'intake',
            priority: 'high',
            requesterId: '22222222-2222-4222-8222-222222222222',
            requesterName: 'Riley Requester',
            assigneeId: null,
            createdAt: '2026-12-13T07:10:00.000Z',
            updatedAt: '2026-12-13T07:10:00.000Z',
          },
          allowedTransitions: ['triage', 'escalated'],
          timeline: [
            {
              id: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
              kind: 'audit_event',
              title: 'case.created',
              summary: 'Initialized in intake',
              actorRole: 'requester',
              actorName: null,
              fromState: null,
              toState: 'intake',
              createdAt: '2026-12-13T07:10:00.000Z',
            },
          ],
          caseFile: {
            caseId,
            title: 'WhatsApp delivery failing',
            description: 'Customers are not receiving OTP WhatsApp messages.',
            state: 'intake',
            facts: [
              {
                id: 'cccccccc-cccc-4ccc-8ccc-000000000001',
                factKey: 'channel',
                value: 'WhatsApp OTP',
                source: 'requester',
                confidence: 1,
              },
            ],
            openQuestions: [],
            hypotheses: [],
            decisions: [],
            evidence: [],
            recentMessages: [],
            totalMessageCount: 1,
          },
          classifications: [
            {
              id: 'dddddddd-dddd-4ddd-8ddd-000000000001',
              category: 'bug',
              rationale: 'OTP delivery failures diverge from expected webhook behavior.',
              evidenceIds: [],
              confidence: 0.85,
              whatWouldChangeDecision: 'Evidence of intentional carrier maintenance window.',
              isCurrent: true,
              supersedesId: null,
              createdBy: 'agent',
              createdAt: '2026-12-13T07:11:00.000Z',
            },
          ],
          messages: [
            {
              id: 'eeeeeeee-eeee-4eee-8eee-000000000001',
              senderRole: 'agent',
              content: 'Which borrower phone prefix or template is failing?',
              createdAt: '2026-12-13T07:11:00.000Z',
            },
          ],
          toolCalls: [
            {
              id: 'ffffffff-ffff-4fff-8fff-000000000001',
              toolName: 'search_logs',
              policyDecision: 'allow',
              input: { query: 'whatsapp' },
              output: { matches: [] },
              status: 'completed',
              error: null,
              durationMs: 12,
              createdAt: '2026-12-13T07:11:05.000Z',
            },
            {
              id: 'ffffffff-ffff-4fff-8fff-000000000002',
              toolName: 'write_production_db',
              policyDecision: 'deny',
              input: { sql: 'DELETE' },
              output: null,
              status: 'denied',
              error: 'Write or merge tool is strictly prohibited',
              durationMs: 1,
              createdAt: '2026-12-13T07:11:06.000Z',
            },
          ],
          prdVersions: [],
          conflicts: [],
          approvals: [],
          tickets: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderAtRoute(`/cases/${caseId}`);

    await waitFor(() => {
      expect(screen.getByText('WhatsApp delivery failing')).toBeInTheDocument();
    });
    expect(screen.getByText('Case Timeline & Audit Trail')).toBeInTheDocument();
    expect(screen.getByText('Initialized in intake')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to triage' })).toBeInTheDocument();
    expect(screen.getByText('Case File')).toBeInTheDocument();
    expect(screen.getByText(/WhatsApp OTP/)).toBeInTheDocument();
    expect(screen.getByText('Classification')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Override Classification/i })).toBeInTheDocument();
    expect(
      screen.getByText('Which borrower phone prefix or template is failing?'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Tool-Call Gateway Log/)).toBeInTheDocument();
    expect(screen.getByText('search_logs')).toBeInTheDocument();
    expect(screen.getByText('write_production_db')).toBeInTheDocument();
  });
});
