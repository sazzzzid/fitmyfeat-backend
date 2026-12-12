import { HttpException } from '@nestjs/common';

export const TOO_MANY_ATTEMPTS = 'Too many attempts, try again later';

/** 429 with a Retry-After header, written by PlatformExceptionFilter. */
export class TooManyAttemptsException extends HttpException {
  constructor(
    readonly retryAfterSeconds: number,
    message: string = TOO_MANY_ATTEMPTS,
  ) {
    super(message, 429);
  }
}
