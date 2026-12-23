export interface AppError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, unknown>;
}

export function createAppError(
  statusCode: number,
  code: string,
  message: string,
  details?: Record<string, unknown>
): AppError {
  const err = new Error(message) as AppError;
  err.statusCode = statusCode;
  err.code = code;
  err.details = details;
  return err;
}
