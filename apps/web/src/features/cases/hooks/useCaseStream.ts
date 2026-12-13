import { API_V1_PREFIX } from '@resolveai/shared';
import { useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { caseDetailQueryKey } from './useCases';

/**
 * Subscribes to live Server-Sent Events for a case and invalidates
 * TanStack Query cache whenever the worker or another user updates the case.
 */
export function useCaseStream(caseId: string): boolean {
  const queryClient = useQueryClient();
  const [connected, setConnected] = React.useState(false);

  React.useEffect(() => {
    if (!caseId || typeof EventSource === 'undefined') {
      return;
    }

    const mountedAt = performance.now();
    let hasConnectedOnce = false;

    const source = new EventSource(`${API_V1_PREFIX}/cases/${caseId}/events`, {
      withCredentials: true,
    });

    source.addEventListener('connected', () => {
      setConnected(true);
      if (hasConnectedOnce || performance.now() - mountedAt > 300) {
        void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
      }
      hasConnectedOnce = true;
    });

    source.addEventListener('case_updated', () => {
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    });

    source.onerror = () => {
      setConnected(false);
    };

    return () => {
      source.close();
      setConnected(false);
    };
  }, [caseId, queryClient]);

  return connected;
}
