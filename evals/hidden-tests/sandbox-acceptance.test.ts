import { describe, expect, it } from 'vitest';

/**
 * Hidden acceptance test specifications kept exclusively inside ResolveAI (`evals/hidden-tests/`),
 * never in `resolveai-sandbox`, so an autonomous agent cannot read or overfit to them.
 */

export interface SandboxPaymentRow {
  idempotencyKey: string;
  amountPaise: number;
  status: string;
  paidAtIso: string;
}

export function computeExpectedFinanceNetRecoveryIst(
  rows: readonly SandboxPaymentRow[],
  targetIstDate: string,
): number {
  const seenKeys = new Set<string>();
  let total = 0;

  for (const row of rows) {
    if (row.status !== 'succeeded') continue;
    const istDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(row.paidAtIso));

    if (istDate !== targetIstDate) continue;
    if (seenKeys.has(row.idempotencyKey)) continue;
    seenKeys.add(row.idempotencyKey);
    total += row.amountPaise;
  }

  return total;
}

export function computeExpectedPayoffQuote(
  loan: { outstandingPaise: number; accruedPenaltyPaise: number },
  options: { waiverPaise: number; extraDiscountPercent: number },
): { principalDuePaise: number; penaltyDuePaise: number; totalPayablePaise: number } {
  const effectiveWaiver = Math.min(Math.max(0, options.waiverPaise), loan.accruedPenaltyPaise);
  const penaltyDuePaise = loan.accruedPenaltyPaise - effectiveWaiver;
  const principalDuePaise = Math.max(
    0,
    Math.round(loan.outstandingPaise * (1 - options.extraDiscountPercent / 100)),
  );
  return {
    principalDuePaise,
    penaltyDuePaise,
    totalPayablePaise: principalDuePaise + penaltyDuePaise,
  };
}

describe('Hidden sandbox acceptance specifications', () => {
  it('Cause 1: deduplicates payment retries and uses Asia/Kolkata day boundary', () => {
    const sampleRows: SandboxPaymentRow[] = [
      {
        idempotencyKey: 'idem-pay-101',
        amountPaise: 1_500_000,
        status: 'succeeded',
        paidAtIso: '2026-12-10T03:15:00.000Z',
      },
      {
        idempotencyKey: 'idem-pay-101',
        amountPaise: 1_500_000,
        status: 'succeeded',
        paidAtIso: '2026-12-10T03:16:00.000Z',
      },
      {
        idempotencyKey: 'idem-pay-102',
        amountPaise: 1_200_000,
        status: 'succeeded',
        paidAtIso: '2026-12-09T20:15:00.000Z',
      },
      {
        idempotencyKey: 'idem-pay-103',
        amountPaise: 1_500_000,
        status: 'succeeded',
        paidAtIso: '2026-12-10T08:00:00.000Z',
      },
    ];

    expect(computeExpectedFinanceNetRecoveryIst(sampleRows, '2026-12-10')).toBe(4_200_000);
  });

  it('Cause 5: caps penalty waiver at accruedPenaltyPaise and rounds half-up without negative balance', () => {
    const edgeCase = computeExpectedPayoffQuote(
      { outstandingPaise: 2_000_000, accruedPenaltyPaise: 20_000 },
      { waiverPaise: 50_000, extraDiscountPercent: 1.5 },
    );

    expect(edgeCase.penaltyDuePaise).toBe(0);
    expect(edgeCase.principalDuePaise).toBe(1_970_000);
    expect(edgeCase.totalPayablePaise).toBe(1_970_000);
  });
});
