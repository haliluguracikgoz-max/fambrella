import { pino, type Logger as PinoLogger } from 'pino';

export type Logger = Pick<PinoLogger, 'debug' | 'info' | 'warn' | 'error'>;

/**
 * Errors from the database carry the values of the failed query, so only their type, code and the part of the
 * message that cannot contain data are written. A value of the wrong form (class 22 of PostgreSQL) and text that is no
 * JSON are quoted in the message itself, so that is left out altogether.
 */
export function describeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: typeof error };
  const cause = error.cause;
  const code = (error as { code?: unknown }).code;
  const query = (error as { query?: unknown }).query;
  const quotes = error instanceof SyntaxError || (typeof code === 'string' && code.startsWith('22'));
  const message = typeof query === 'string' ? `Failed query: ${query}` : error.message;
  return {
    type: error.name,
    message: quotes ? 'left out, it quotes what was entered' : message.slice(0, 500),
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
