import { afterEach, describe, expect, it } from 'vitest';
import {
  closeCaseUpdatesListeners,
  setCaseEventClientFactoryForTests,
  subscribeCaseUpdates,
  type ListenClientLike,
} from './case-events.repository.js';

describe('CaseEvents multiplexer', () => {
  afterEach(async () => {
    await closeCaseUpdatesListeners();
    setCaseEventClientFactoryForTests(undefined);
  });

  it('multiplexes multiple case subscribers onto a single persistent LISTEN client', async () => {
    let connectCalls = 0;
    const handlers = new Map<string, Array<(arg: unknown) => void>>();

    setCaseEventClientFactoryForTests((): ListenClientLike => {
      connectCalls += 1;
      return {
        connect: async () => undefined,
        query: async () => undefined,
        end: async () => undefined,
        on: (event, cb) => {
          const list = handlers.get(event) ?? [];
          list.push(cb);
          handlers.set(event, list);
        },
      };
    });

    const caseACount = { count: 0 };
    const caseBCount = { count: 0 };
    const unsubA = await subscribeCaseUpdates('postgresql://localhost/db1', 'case-a', () => {
      caseACount.count += 1;
    });
    const unsubB = await subscribeCaseUpdates('postgresql://localhost/db1', 'case-b', () => {
      caseBCount.count += 1;
    });

    expect(connectCalls).toBe(1);

    for (const cb of handlers.get('notification') ?? []) {
      cb({ channel: 'case_updates', payload: 'case-a' });
    }

    expect(caseACount.count).toBe(1);
    expect(caseBCount.count).toBe(0);

    await unsubA();
    for (const cb of handlers.get('notification') ?? []) {
      cb({ channel: 'case_updates', payload: 'case-a' });
      cb({ channel: 'case_updates', payload: 'case-b' });
    }

    expect(caseACount.count).toBe(1);
    expect(caseBCount.count).toBe(1);
    await unsubB();
  });
});
