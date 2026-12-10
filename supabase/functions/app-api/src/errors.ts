// 오류 응답 (docs/04_API명세서.md §1.1)
export type ErrorCode =
  | 'VALIDATION_FAILED' | 'GUARDIAN_CONSENT_PENDING' | 'MEMBER_REQUIRED' | 'GROUP_NOT_FOUND'
  | 'PHOTO_MISSING' | 'DAILY_LIMIT' | 'UPGRADE_REQUIRED' | 'RATE_LIMITED' | 'NOT_FOUND' | 'SERVER_ERROR'
  | 'LOGIN_FAILED' | 'ALREADY_MEMBER' | 'PASSWORD_CHANGE_REQUIRED';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400, GUARDIAN_CONSENT_PENDING: 403, MEMBER_REQUIRED: 401, GROUP_NOT_FOUND: 404,
  PHOTO_MISSING: 409, DAILY_LIMIT: 409, UPGRADE_REQUIRED: 426, RATE_LIMITED: 429, NOT_FOUND: 404, SERVER_ERROR: 500,
  LOGIN_FAILED: 401, ALREADY_MEMBER: 409, PASSWORD_CHANGE_REQUIRED: 403,
};

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly field?: string;
  readonly retryAfter?: number;
  constructor(code: ErrorCode, message: string, field?: string, retryAfter?: number) {
    super(message);
    this.code = code;
    this.field = field;
    this.retryAfter = retryAfter;
    this.status = STATUS[code];
  }
  body() {
    return { error: { code: this.code, message: this.message, ...(this.field ? { details: { field: this.field } } : {}) } };
  }
}

export const isErrorCode = (s: string): s is ErrorCode => s in STATUS;

export const invalid = (message: string, field?: string) => new AppError('VALIDATION_FAILED', message, field);
