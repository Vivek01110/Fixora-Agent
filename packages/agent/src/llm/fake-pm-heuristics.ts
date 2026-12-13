export function buildFakePmResponse(systemPrompt: string, userPrompt: string): string {
  const lower = userPrompt.toLowerCase();

  if (systemPrompt.includes('PM_TICKET_BREAKDOWN')) {
    if (lower.includes('conflict') || lower.includes('finance') || lower.includes('operations')) {
      return JSON.stringify({
        tickets: [
          {
            key: 't1',
            title: 'Expose separate Finance Net Settled and Operations Gross Output metrics',
            description: 'Keep distinct query definitions in reporting-rules.json and API response.',
            acceptanceCriteria: [
              'Finance endpoint returns deduplicated settled cash in IST',
              'Operations endpoint returns gross attempts plus PTP commitments',
            ],
            dependsOnKeys: [],
          },
          {
            key: 't2',
            title: 'Display labeled Finance and Operations summary cards side by side',
            description: 'Render explicit metric definitions in the reports view without merging totals.',
            acceptanceCriteria: [
              'UI displays department badge and definition tooltip on each metric card',
            ],
            dependsOnKeys: ['t1'],
          },
        ],
      });
    }

    return JSON.stringify({
      tickets: [
        {
          key: 't1',
          title: 'Add structured disposition templates and post-call summary API',
          description: 'Provide quick disposition shortcuts and optional AI call summary draft.',
          acceptanceCriteria: [
            'POST /api/dialer/disposition saves structured code without overwriting audit notes',
            'Untrusted borrower notes are sanitized and never executed as instructions',
          ],
          dependsOnKeys: [],
        },
        {
          key: 't2',
          title: 'Add agent wrap-up assistant UI and measure wrap_up_seconds baseline',
          description: 'Surface one-click disposition presets and optional draft summary in dialer UI.',
          acceptanceCriteria: [
            'Agent can review and confirm disposition before saving to call_logs',
          ],
          dependsOnKeys: ['t1'],
        },
      ],
    });
  }

  const isConflictScenario =
    lower.includes('conflict') ||
    (lower.includes('finance') && lower.includes('operations')) ||
    lower.includes('contradict');

  if (isConflictScenario) {
    return JSON.stringify({
      prd: {
        title: 'Departmental Collections Reporting Separation',
        problem:
          'Finance and Operations disagree on the definition of Daily Collections in the collections summary report.',
        users: ['Finance Analysts', 'Operations Supervisors'],
        currentBaseline: 'unknown',
        impactAndOutcome: 'Eliminate weekly reporting disputes by separating settled cash from operational output.',
        evidence: [],
        goals: ['Preserve both Finance and Operations definitions transparently'],
        nonGoals: ['Merging settled accounting numbers with promise-to-pay projections'],
        challengedAssumptions: [
          'Challenged assumption that a single unified number can satisfy both GAAP cash reconciliation and ops call tracking.',
        ],
        existingCapabilities: ['GET /api/reports/collections-summary?department=finance|operations'],
        alternatives: [
          {
            title: 'Dual Labeled Report Views (Non-AI)',
            description: 'Separate Finance Net Settled Recovery and Operations Gross Output explicitly in UI and API.',
            isAi: false,
            tradeOffs: 'Requires users to pick or view both metrics side by side.',
          },
          {
            title: 'AI Reconciliation Summary Narrative',
            description: 'Generate automated variance explanation between the two numbers.',
            isAi: true,
            tradeOffs: 'Adds LLM latency when simple deterministic variance breakdown suffices.',
          },
        ],
        requirements: [
          {
            title: 'Explicit Departmental Metric Labeling',
            description: 'Label Finance Net Settled Recovery separately from Operations Gross Output.',
            acceptanceCriteria: ['Both metrics include explicit definitions and IST date basis'],
            priority: 'high',
          },
        ],
        edgeCases: ['Pending retries at IST midnight must only appear in Operations Gross Output'],
        dependencies: ['resolveai-sandbox reporting-rules.json'],
        openQuestions: ['Should default report view display both cards side by side?'],
        acceptanceCriteria: ['Stakeholder conflict is resolved and recorded before delivery'],
        successMetrics: [
          { metric: 'Weekly reconciliation discrepancy disputes', baseline: 'unknown', target: 'unknown' },
        ],
        agreedDecisions: ['Retain idempotency_key deduplication for Finance Net Settled Recovery'],
      },
      conflicts: [
        {
          topic: 'Daily Collections Report Default Definition',
          stakeholderAName: 'Finance Manager',
          stakeholderARole: 'finance',
          statementA: 'Only settled cash deduplicated by idempotency_key counts as Daily Collections.',
          recordedAAt: '2026-12-10T09:00:00.000Z',
          stakeholderBName: 'Operations Manager',
          stakeholderBRole: 'operations',
          statementB: 'Daily Collections must include pending payment attempts and promise-to-pay commitments.',
          recordedBAt: '2026-12-10T09:30:00.000Z',
          decisionOwnerRole: 'approver',
        },
      ],
      summaryReply:
        'Detected a stakeholder conflict between Finance and Operations. Recorded both positions side by side; approval is blocked until the decision owner resolves it.',
    });
  }

  return JSON.stringify({
    prd: {
      title: 'Reduce Recovery Agent Post-Call Wrap-Up Time',
      problem:
        'Recovery agents spend excessive post-call time manually entering disposition codes and CRM notes.',
      users: ['Recovery Call Agents', 'Operations Team Leads'],
      currentBaseline: lower.includes('265') || lower.includes('wrap_up') ? '~265s avg wrap_up_seconds vs ~95s talk_seconds' : 'unknown',
      impactAndOutcome: 'Reduce manual post-call wrap-up overhead so agents can handle more borrower calls accurately.',
      evidence: [],
      goals: ['Cut manual disposition entry friction while preserving accurate call_logs audit notes'],
      nonGoals: ['Autonomous loan waivers or automated compliance overrides'],
      challengedAssumptions: [
        'Challenged assumption that generative AI alone is required before fixing repetitive manual disposition form fields.',
      ],
      existingCapabilities: ['call_logs table records talk_seconds, wrap_up_seconds, disposition, notes'],
      alternatives: [
        {
          title: 'One-Click Disposition Templates & CRM Auto-Fill (Non-AI)',
          description: 'Add structured disposition shortcuts and auto-populate loan metadata without LLM calls.',
          isAi: false,
          tradeOffs: 'Zero inference cost and sub-50ms latency, though free-text call summaries remain manual.',
        },
        {
          title: 'AI Call Transcript Summary & Suggested Disposition',
          description: 'Draft call summary and suggest disposition code for human agent confirmation.',
          isAi: true,
          tradeOffs: 'Reduces free-text typing further; requires strict human confirmation and PII redaction.',
        },
      ],
      requirements: [
        {
          title: 'Human-Confirmed Disposition & Summary Workflow',
          description: 'Present structured disposition presets and optional draft summary before saving call_logs.',
          acceptanceCriteria: [
            'Agents explicitly confirm disposition before persistence',
            'wrap_up_seconds metric continues to be logged accurately',
          ],
          priority: 'high',
        },
      ],
      edgeCases: ['Borrower call notes containing prompt-injection text must remain untrusted data'],
      dependencies: ['resolveai-sandbox dialer API and call_logs schema'],
      openQuestions: ['Which call dispositions account for the longest wrap-up duration?'],
      acceptanceCriteria: [
        'Non-AI disposition shortcuts shipped alongside measurable wrap_up_seconds telemetry',
      ],
      successMetrics: [
        {
          metric: 'Average post-call wrap_up_seconds',
          baseline: lower.includes('265') ? '265s' : 'unknown',
          target: 'unknown',
        },
      ],
      agreedDecisions: ['Agent confirmation is mandatory before finalizing any call disposition'],
    },
    conflicts: [],
    summaryReply:
      'Drafted PRD for reducing post-call wrap-up time, including a non-AI template alternative and unknown targets pending stakeholder confirmation.',
  });
}
