import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';

function renderAt(route: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Auth UX, Signup page, and Logged-in HomePage behavior', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides Sign in and Create account buttons on HomePage when user is already logged in', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              email: 'requester@resolveai.local',
              name: 'Riley Requester',
              role: 'requester',
              isActive: true,
              createdAt: '2026-12-13T07:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/notifications')) {
        return new Response(JSON.stringify({ notifications: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          status: 'ok',
          service: 'api',
          database: { status: 'up', pgvector: true, latencyMs: 1.5 },
          requestId: 'req-1',
          timestamp: '2026-12-13T07:30:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderAt('/');

    await waitFor(() => {
      expect(screen.getByText('Sign out')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Sign in/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create account/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Cases Workspace/i })).toBeInTheDocument();
    expect(screen.getByText(/Signed in as requester/i)).toBeInTheDocument();
  });

  it('validates and submits new requester account registration on /signup', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Not signed in', requestId: '1' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/auth/register')) {
        return new Response(
          JSON.stringify({
            user: {
              id: '22222222-2222-4222-8222-222222222222',
              email: 'newuser@resolveai.local',
              name: 'New Candidate',
              role: 'requester',
              isActive: true,
              createdAt: '2026-12-13T08:00:00.000Z',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/notifications')) {
        return new Response(JSON.stringify({ notifications: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ cases: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderAt('/signup');

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'New Candidate' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), {
      target: { value: 'newuser@resolveai.local' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StrongPass123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/register',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    await waitFor(() => {
      expect(screen.getByText('No matching cases')).toBeInTheDocument();
    });
  });
});
