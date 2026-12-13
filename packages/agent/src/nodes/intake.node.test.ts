import { describe, expect, it } from 'vitest';
import { filterNovelQuestions } from './intake.node.js';

describe('filterNovelQuestions', () => {
  it('filters out questions already in openQuestions, priorThreadQuestions, or known facts, and caps at 2', () => {
    const result = filterNovelQuestions(
      [
        'What date did this occur?',
        'Which loan ID is affected?',
        'What is the expected dashboard amount?',
        'Which user role reported this?',
      ],
      {
        caseId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
        title: 'Dashboard bug',
        description: 'Numbers are wrong',
        state: 'triage',
        facts: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            factKey: 'loan_id',
            value: 'LN-1001',
            source: 'initial_message',
            confidence: 1,
          },
        ],
        openQuestions: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            question: 'What date did this occur?',
            status: 'open',
            answer: null,
          },
        ],
        hypotheses: [],
        decisions: [],
        evidence: [],
        recentMessages: [],
        totalMessageCount: 1,
      },
      ['Which user role reported this?'],
    );

    expect(result).toEqual(['What is the expected dashboard amount?']);
  });
});
