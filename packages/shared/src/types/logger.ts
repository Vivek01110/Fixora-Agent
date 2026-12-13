import pino, { type Logger } from 'pino';

export interface LogContext {
  service: string;
  request_id?: string;
  case_id?: string | null;
}

export type StructuredLogger = Logger;

/**
 * Creates a JSON structured logger configured for ResolveAI services.
 * All logs carry service metadata and optional `case_id` / `request_id` bindings.
 */
export function createLogger(
  service: string,
  level: string = 'info',
  bindings: Partial<Omit<LogContext, 'service'>> = {},
): StructuredLogger {
  return pino({
    level,
    timestamp: pino.stdTimeFunctions.isoTime,
    base: {
      service,
      case_id: bindings.case_id ?? null,
      ...(bindings.request_id ? { request_id: bindings.request_id } : {}),
    },
    formatters: {
      level(label) {
        return { level: label };
      },
    },
  });
}
