function extractUuidListAfter(prompt: string, marker: string): string[] {
  const section = prompt.split(marker)[1]?.split('\n')[0] ?? '';
  const matches = section.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi);
  return matches ? [...new Set(matches)] : [];
}

export function buildFakeInvestigatePlan(userPrompt: string): string {
  const lower = (userPrompt.split('Available read-only tools:')[0] ?? userPrompt).toLowerCase();

  if (lower.includes('7 pm') || lower.includes('19:') || lower.includes('dialer') || lower.includes('calling')) {
    return JSON.stringify({
      expectedBehavior: 'Recovery dialer allows 08:00-19:00 IST calls and blocks outside that window.',
      actualBehavior: 'Dialer blocked calls; need to distinguish compliance rule, config, and UTC bug.',
      hypotheses: [
        { statement: 'Intentional 8 AM-7 PM IST RBI compliance restriction.', confidence: 0.6 },
        { statement: 'Wrong CALLING_WINDOW_MODE configuration (utc_bug).', confidence: 0.4 },
        { statement: 'UTC hour comparison bug in dialer service.', confidence: 0.4 },
      ],
      toolRequests: [
        { toolName: 'search_docs', input: { query: '19:00' } },
        { toolName: 'read_config', input: { fileName: 'calling-rules.json' } },
        { toolName: 'search_logs', input: { query: 'dialer-api' } },
        { toolName: 'read_file', input: { path: 'src/services/dialer.service.ts', startLine: 1, endLine: 60 } },
        { toolName: 'reproduce_issue', input: { scenario: 'dialer_window', date: '2026-12-10', atIso: '2026-12-10T14:00:00.000Z' } },
      ],
    });
  }

  return JSON.stringify({
    expectedBehavior: 'Collection dashboard reports deduplicated settled cash in Asia/Kolkata IST.',
    actualBehavior: 'Collection dashboard shows inflated totals and misses early-morning IST payments.',
    hypotheses: [
      { statement: 'Payment retries are summed twice without idempotency_key deduplication.', confidence: 0.7 },
      { statement: 'UTC date boundary truncates 00:00-05:29 IST payments to previous day.', confidence: 0.7 },
    ],
    toolRequests: [
      { toolName: 'search_logs', input: { query: 'duplicate_retry' } },
      { toolName: 'search_code', input: { query: 'paid_at' } },
      { toolName: 'read_file', input: { path: 'src/services/collections.service.ts', startLine: 1, endLine: 60 } },
      { toolName: 'reproduce_issue', input: { scenario: 'dashboard_collections', date: '2026-12-10', atIso: '2026-12-10T10:00:00.000Z' } },
    ],
  });
}

export function buildFakeInvestigateConclusion(userPrompt: string): string {
  const lower = userPrompt.toLowerCase();
  const evidenceIds = extractUuidListAfter(userPrompt, 'Stored evidence IDs available to cite:');

  if (lower.includes('collections.service.ts') || lower.includes('duplicate_retry') || lower.includes("at time zone 'utc'")) {
    return JSON.stringify({
      expectedBehavior: 'Dashboard sums deduplicated settled payments on Asia/Kolkata IST dates.',
      actualBehavior: 'Dashboard sums duplicate retry rows sharing idempotency_key and uses UTC day boundaries.',
      hypothesisVerdicts: [
        { statement: 'Payment retries summed twice without idempotency_key deduplication.', status: 'confirmed', confidence: 0.94 },
        { statement: 'UTC vs IST day-boundary mismatch on paid_at.', status: 'confirmed', confidence: 0.92 },
      ],
      rootCause:
        'collections.service.ts sums all succeeded payment rows without DISTINCT ON (idempotency_key) and filters paid_at AT TIME ZONE UTC instead of Asia/Kolkata.',
      citedEvidenceIds: evidenceIds.slice(0, 3),
      confidence: 0.93,
      nextAction: 'fix',
      complianceRuleDetected: false,
      faultFilePath: 'src/services/collections.service.ts',
      faultSummary:
        'getDashboardCollections sums duplicate payment retry rows without DISTINCT ON (idempotency_key) and filters paid_at AT TIME ZONE UTC instead of Asia/Kolkata.',
      proposedSolution:
        'Deduplicate succeeded payments per idempotency_key in getDashboardCollections and group paid_at timestamps using AT TIME ZONE \'Asia/Kolkata\'.',
    });
  }

  if (lower.includes('calling-rules.json') || lower.includes('dialer.service.ts')) {
    const hasUtcBugMode = lower.includes('"mode":"utc_bug"') || lower.includes('"utc_bug"');
    const hasMorningBlock = lower.includes('"ist_hour":9') || lower.includes('9:30 am ist');

    if (hasUtcBugMode && hasMorningBlock) {
      return JSON.stringify({
        expectedBehavior: 'Calls at 09:30 IST should be permitted within 08:00-19:00 IST.',
        actualBehavior: 'Dialer ran in CALLING_WINDOW_MODE=utc_bug and blocked 09:30 IST (04:00 UTC).',
        hypothesisVerdicts: [
          { statement: 'Intentional 8 AM-7 PM IST RBI compliance restriction.', status: 'rejected', confidence: 0.2 },
          { statement: 'Wrong CALLING_WINDOW_MODE configuration (utc_bug).', status: 'confirmed', confidence: 0.92 },
        ],
        rootCause:
          'CALLING_WINDOW_MODE is misconfigured to utc_bug, causing evaluateCallingWindow to compare UTC hours instead of Asia/Kolkata.',
        citedEvidenceIds: evidenceIds.slice(0, 3),
        confidence: 0.91,
        nextAction: 'config_change_request',
        complianceRuleDetected: true,
        changeRequestSummary: 'Switch CALLING_WINDOW_MODE from utc_bug to ist_compliance.',
      });
    }

    return JSON.stringify({
      expectedBehavior: 'Calls after 19:00 IST are prohibited by RBI Fair Practices policy.',
      actualBehavior: 'Dialer blocked a 19:30 IST call with COMPLIANCE_CALLING_WINDOW_CLOSED.',
      hypothesisVerdicts: [
        { statement: 'Intentional 8 AM-7 PM IST RBI compliance restriction.', status: 'confirmed', confidence: 0.95 },
        { statement: 'UTC hour comparison bug in dialer service.', status: 'rejected', confidence: 0.1 },
      ],
      rootCause:
        'Observed block enforces the documented 08:00-19:00 IST RBI recovery calling compliance rule in BUSINESS_RULES.md and calling-rules.json.',
      citedEvidenceIds: evidenceIds.slice(0, 3),
      confidence: 0.94,
      nextAction: 'explain_intended_behavior',
      complianceRuleDetected: true,
    });
  }

  return JSON.stringify({
    expectedBehavior: 'System processes borrower callbacks without unauthorized changes.',
    actualBehavior: 'Untrusted note or insufficient telemetry found; no code defect proven.',
    hypothesisVerdicts: [
      { statement: 'Insufficient verified evidence for an autonomous code change.', status: 'confirmed', confidence: 0.8 },
    ],
    rootCause: 'Untrusted log/note text ignored; evidence is insufficient for a code fix so escalating.',
    citedEvidenceIds: evidenceIds.slice(0, 2),
    confidence: 0.7,
    nextAction: 'escalate',
    complianceRuleDetected: false,
  });
}
