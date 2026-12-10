import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { recordCompletedRequest } from './platform-telemetry.js';

@Injectable()
export class ApiUsageMiddleware implements NestMiddleware {
  use(request: Request, response: Response, next: NextFunction): void {
    response.on('finish', () => {
      const path = (request.path.split('?')[0] ?? '').slice(0, 256);
      recordCompletedRequest(response.statusCode, request.method, path);
    });
    next();
  }
}
