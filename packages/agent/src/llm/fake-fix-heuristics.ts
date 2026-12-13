export function buildFakeFixResponse(systemPrompt: string, userPrompt: string): string {
  const lower = userPrompt.toLowerCase();
  const isPayoff = lower.includes('payoff') || lower.includes('waiver') || lower.includes('ln-1002');
  const caseMatch = /"caseId"\s*:\s*"([0-9a-f-]{8})/i.exec(userPrompt);
  const shortId = (caseMatch?.[1] ?? 'case0001').toLowerCase();

  if (systemPrompt.includes('FIX_REGRESSION_TESTER')) {
    if (isPayoff) {
      return JSON.stringify({
        testFilePath: `src/regressions/${shortId}.regression.test.ts`,
        testContent: `import { describe, expect, it } from 'vitest';
import { calculatePayoffQuote } from '../services/payoff.service.js';

describe('regression ${shortId}', () => {
  it('caps penalty waiver at accruedPenaltyPaise without reducing principal', () => {
    const q = calculatePayoffQuote(
      { outstandingPaise: 2_000_000, accruedPenaltyPaise: 20_000 },
      { waiverPaise: 50_000, extraDiscountPercent: 1.5 },
    );
    expect(q.penaltyDuePaise).toBe(0);
    expect(q.principalDuePaise).toBe(1_970_000);
  });
});
`,
        expectedFailureReason: 'Planted payoff bug subtracts uncapped waiver from outstandingPaise.',
      });
    }

    return JSON.stringify({
      testFilePath: `src/regressions/${shortId}.regression.test.ts`,
      testContent: `import { describe, expect, it } from 'vitest';
import { getDashboardCollections } from '../services/collections.service.js';

describe('regression ${shortId}', () => {
  it('deduplicates idempotency_key retries and uses Asia/Kolkata day boundary', async () => {
    const queries: string[] = [];
    const mockPool = {
      query: async (sqlText: string) => {
        queries.push(sqlText);
        if (sqlText.includes('FROM payments')) {
          return { rows: [{ total_paise: '4200000', cnt: '3' }] };
        }
        return { rows: [{ total_calls: '0', avg_talk: '0', avg_wrap: '0' }] };
      },
    };
    const res = await getDashboardCollections(mockPool as never, '2026-12-10');
    expect(res.timezoneUsed).toBe('Asia/Kolkata');
    expect(queries[0]).toContain('DISTINCT ON (idempotency_key)');
    expect(queries[0]).toContain("AT TIME ZONE 'Asia/Kolkata'");
  });
});
`,
      expectedFailureReason: 'Planted dashboard query lacks idempotency_key dedup and uses UTC.',
    });
  }

  if (systemPrompt.includes('FIX_REVISER')) {
    if (isPayoff) {
      return JSON.stringify({
        wrongAssumption: 'Assumed changing Math.floor to Math.round resolved the quote discrepancy.',
        revisedHypothesis: 'Waiver subtraction also bled into principal and still fails edge constraints.',
        targetFile: 'src/services/payoff.service.ts',
        updatedContent: `export function calculatePayoffQuote(
  loan: { outstandingPaise: number; accruedPenaltyPaise: number },
  options: { waiverPaise: number; extraDiscountPercent: number },
) {
  const discountedPrincipal = Math.round(
    (loan.outstandingPaise - options.waiverPaise) * (1 - options.extraDiscountPercent / 100),
  );
  return {
    principalDuePaise: discountedPrincipal,
    penaltyDuePaise: loan.accruedPenaltyPaise,
    totalPayablePaise: discountedPrincipal + loan.accruedPenaltyPaise,
  };
}
`,
        rationale: 'Naive rounding revision still leaves uncapped waiver bug to test escalation.',
        riskAssessment: 'High risk: payoff quote logic remains incomplete.',
      });
    }
  }

  if (isPayoff) {
    return JSON.stringify({
      targetFile: 'src/services/payoff.service.ts',
      updatedContent: `export function calculatePayoffQuote(
  loan: { outstandingPaise: number; accruedPenaltyPaise: number },
  options: { waiverPaise: number; extraDiscountPercent: number },
) {
  const discountedPrincipal = Math.round(
    (loan.outstandingPaise - options.waiverPaise) * (1 - options.extraDiscountPercent / 100),
  );
  return {
    principalDuePaise: discountedPrincipal,
    penaltyDuePaise: loan.accruedPenaltyPaise,
    totalPayablePaise: discountedPrincipal + loan.accruedPenaltyPaise,
  };
}
`,
      rationale: 'Initial naive rounding attempt.',
      riskAssessment: 'Medium risk.',
    });
  }

  return JSON.stringify({
    targetFile: 'src/services/collections.service.ts',
    updatedContent: `import type { Pool } from 'pg';

export interface DashboardCollectionsResult {
  date: string;
  timezoneUsed: string;
  totalCollectedPaise: number;
  paymentCount: number;
  callMetrics: {
    totalCalls: number;
    avgTalkSeconds: number;
    avgWrapUpSeconds: number;
    wrapUpSharePercent: number;
    dispositions: Record<string, number>;
  };
}

export async function getDashboardCollections(
  pool: Pool,
  date: string,
): Promise<DashboardCollectionsResult> {
  const paymentRes = await pool.query<{ total_paise: string | null; cnt: string }>(
    \`SELECT COALESCE(SUM(amount_paise), 0)::text AS total_paise, COUNT(*)::text AS cnt
     FROM (
       SELECT DISTINCT ON (idempotency_key) amount_paise
       FROM payments
       WHERE status = 'succeeded'
         AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
       ORDER BY idempotency_key, attempt_no ASC
     ) deduped\`,
    [date],
  );

  const callRes = await pool.query<{
    total_calls: string;
    avg_talk: string | null;
    avg_wrap: string | null;
  }>(
    \`SELECT
       COUNT(*)::text AS total_calls,
       ROUND(AVG(talk_seconds))::text AS avg_talk,
       ROUND(AVG(wrap_up_seconds))::text AS avg_wrap
     FROM call_logs
     WHERE (started_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date\`,
    [date],
  );

  const dispRes = await pool.query<{ disposition: string; cnt: string }>(
    \`SELECT disposition, COUNT(*)::text AS cnt
     FROM call_logs
     WHERE (started_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
     GROUP BY disposition\`,
    [date],
  );

  const payRow = paymentRes.rows[0];
  const callRow = callRes.rows[0];
  const avgTalkSeconds = Number(callRow?.avg_talk ?? 0);
  const avgWrapUpSeconds = Number(callRow?.avg_wrap ?? 0);
  const totalHandle = avgTalkSeconds + avgWrapUpSeconds;
  const wrapUpSharePercent =
    totalHandle > 0 ? Math.round((avgWrapUpSeconds / totalHandle) * 100) : 0;

  const dispositions: Record<string, number> = {};
  for (const row of dispRes.rows) {
    dispositions[row.disposition] = Number(row.cnt);
  }

  return {
    date,
    timezoneUsed: 'Asia/Kolkata',
    totalCollectedPaise: Number(payRow?.total_paise ?? 0),
    paymentCount: Number(payRow?.cnt ?? 0),
    callMetrics: {
      totalCalls: Number(callRow?.total_calls ?? 0),
      avgTalkSeconds,
      avgWrapUpSeconds,
      wrapUpSharePercent,
      dispositions,
    },
  };
}
`,
    rationale: 'Deduplicate succeeded payments by idempotency_key and bucket paid_at in Asia/Kolkata.',
    riskAssessment: 'Low risk: read query scoped to dashboard collections summary with regression coverage.',
  });
}
