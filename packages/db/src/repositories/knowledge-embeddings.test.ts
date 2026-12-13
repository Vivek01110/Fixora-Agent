import { describe, expect, it } from 'vitest';
import { computeDeterministicEmbedding, formatPgVectorLiteral } from './knowledge-embeddings.js';

function cosine(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return sum;
}

describe('Knowledge deterministic embeddings', () => {
  it('ranks semantically overlapping text much closer than unrelated text', () => {
    const query = computeDeterministicEmbedding('collection dashboard duplicate retry payments IST');
    const match = computeDeterministicEmbedding(
      'Payment retry attempts counted twice on the collections dashboard IST report',
    );
    const unrelated = computeDeterministicEmbedding('WhatsApp template OTP phone prefix validation');

    expect(cosine(query, match)).toBeGreaterThan(cosine(query, unrelated));
    expect(formatPgVectorLiteral(query).startsWith('[')).toBe(true);
    expect(query).toHaveLength(1536);
  });
});
