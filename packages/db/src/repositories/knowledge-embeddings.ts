export const KNOWLEDGE_EMBEDDING_DIMS = 1536;

/**
 * Generates a deterministic normalized 1536-dimensional embedding vector using
 * character trigram & token hashing so pgvector cosine distance works reliably
 * in offline, test, and seeded environments without requiring network calls.
 */
export function computeDeterministicEmbedding(text: string): number[] {
  const vec = new Array<number>(KNOWLEDGE_EMBEDDING_DIMS).fill(0);
  const normalized = text.toLowerCase().replace(/[^a-z0-9_]+/g, ' ').trim();
  if (!normalized) {
    vec[0] = 1;
    return vec;
  }

  const tokens = normalized.split(/\s+/);
  for (const token of tokens) {
    addFeature(vec, `w:${token}`, 2.0);
    for (let i = 0; i <= token.length - 3; i += 1) {
      addFeature(vec, `g:${token.slice(i, i + 3)}`, 1.0);
    }
  }

  let normSq = 0;
  for (let i = 0; i < KNOWLEDGE_EMBEDDING_DIMS; i += 1) {
    normSq += vec[i]! * vec[i]!;
  }
  const magnitude = Math.sqrt(normSq) || 1;
  for (let i = 0; i < KNOWLEDGE_EMBEDDING_DIMS; i += 1) {
    vec[i] = Number((vec[i]! / magnitude).toFixed(6));
  }
  return vec;
}

function addFeature(vec: number[], feature: string, weight: number): void {
  let hash = 2166136261;
  for (let i = 0; i < feature.length; i += 1) {
    hash ^= feature.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % KNOWLEDGE_EMBEDDING_DIMS;
  const sign = (hash & 1) === 0 ? 1 : -1;
  vec[idx] = (vec[idx] ?? 0) + sign * weight;
}

export function formatPgVectorLiteral(vec: readonly number[]): string {
  return `[${vec.join(',')}]`;
}
