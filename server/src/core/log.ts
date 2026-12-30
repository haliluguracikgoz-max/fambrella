import { pino, type Logger as PinoLogger } from 'pino';

export type Logger = Pick<PinoLogger, 'debug' | 'info' | 'warn' | 'error'>;

/**
 * Errors from the database carry the values of the failed query, so only their type, code and the part of the
 * message that cannot contain data are written.
 */
export function describeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: typeof error };
  const cause = error.cause;
  const code = (error as { code?: unknown }).code;
  const query = (error as { query?: unknown }).query;
  return {
    type: error.name,
    message: typeof query === 'string' ? `Failed query: ${query.slice(0, 500)}` : error.message.slice(0, 500),
    ...(typeof code === 'string' && { code }),
    stack: error.stack
      ?.split('\n')
      .filter((line) => /^\s+at /.test(line))
      .slice(0, 12)
      .join('\n'),
    ...(cause instanceof Error && { cause: describeError(cause) }),
  };
}

export function createLogger(level: string): PinoLogger {
  return pino({
    level,
    base: null,
    formatters: { level: (label) => ({ level: label }) },
    messageKey: 'message',
    timestamp: pino.stdTimeFunctions.isoTime,
    serializers: { err: describeError },
  });
}
