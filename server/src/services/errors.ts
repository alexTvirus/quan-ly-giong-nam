export type ErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'BUSINESS_RULE' | 'CONFLICT' | 'FORBIDDEN' | 'UNAUTHORIZED';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400, NOT_FOUND: 404, BUSINESS_RULE: 422, CONFLICT: 409, FORBIDDEN: 403, UNAUTHORIZED: 401,
};

export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message: string, readonly details?: unknown) {
    super(message);
    this.status = STATUS[code];
  }
}

export const notFound = (what: string) => new AppError('NOT_FOUND', `Không tìm thấy ${what}.`);
export const rule = (message: string, details?: unknown) => new AppError('BUSINESS_RULE', message, details);
export const invalid = (message: string, details?: unknown) => new AppError('VALIDATION', message, details);
