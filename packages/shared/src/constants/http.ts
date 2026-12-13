export const REQUEST_ID_HEADER = 'x-request-id';

export const API_V1_PREFIX = '/api/v1';

export const WORKER_QUEUES = {
  PING_WORKER: 'ping_worker',
  RUN_CASE_AGENT: 'run_case_agent',
  FOLLOW_UP_SWEEP: 'follow_up_sweep',
} as const;

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;
