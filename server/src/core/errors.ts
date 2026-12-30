import type { Text } from './i18n.ts';

export const ERROR_STATUS = {
  invalid_request: 400,
  unauthorized: 401,
  licence_required: 402,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  gone: 410,
  code_invalid: 422,
  code_expired: 422,
  invite_invalid: 422,
  rate_limited: 429,
  internal: 500,
  mail_unavailable: 503,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;

/**
 * The only error a module throws on purpose. The caller sees `text` in their own language, or the general sentence
 * for the code when there is none: `throw new AppError('conflict', { text: { key: 'trips.alreadyRunning' } })`.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly text: Text | undefined;
  readonly details: Record<string, unknown>;

  constructor(code: ErrorCode, options: { text?: Text; details?: Record<string, unknown> } = {}) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.text = options.text;
    this.details = options.details ?? {};
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }
}
