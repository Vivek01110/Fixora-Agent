import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';

describe('App shell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders layout and displays live healthy status from /api/v1/health', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Not signed in', requestId: '1' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          status: 'ok',
          service: 'api',
          database: {
            status: 'up',
            pgvector: true,
            latencyMs: 2.1,
          },
          requestId: 'req-web-test-1',
          timestamp: '2026-12-13T07:30:00.000Z',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText('ResolveAI')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Autonomous AI Product & Engineering Platform/i }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Healthy')).toBeInTheDocument();
    });

    expect(screen.getByText(/Connected \(2\.1 ms\)/)).toBeInTheDocument();
    expect(screen.getByText('Enabled')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/health',
      expect.objectContaining({ credentials: 'include' }),
    );
  });
});
