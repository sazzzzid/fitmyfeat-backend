export interface ApiUsage {
  scope: 'process';
  startedAt: string;
  totalRequests: number;
  successCount: number;
  clientErrorCount: number;
  serverErrorCount: number;
}

export interface ApplicationError {
  occurredAt: string;
  statusCode: number;
  method: string;
  path: string;
}

const ERROR_LIMIT = 20;
const ACCESS_LIMIT = 30;
const PATH_LIMIT = 256;

const state: {
  startedAt: string;
  totalRequests: number;
  successCount: number;
  clientErrorCount: number;
  serverErrorCount: number;
  errors: ApplicationError[];
  access: ApplicationError[];
} = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  successCount: 0,
  clientErrorCount: 0,
  serverErrorCount: 0,
  errors: [],
  access: [],
};

export function recordCompletedRequest(
  statusCode: number,
  method: string,
  path: string,
): void {
  state.totalRequests += 1;
  state.access.unshift({
    occurredAt: new Date().toISOString(),
    statusCode,
    method,
    path: path.slice(0, PATH_LIMIT).split('?')[0] ?? '',
  });
  if (state.access.length > ACCESS_LIMIT) {
    state.access.length = ACCESS_LIMIT;
  }
  if (statusCode >= 500) {
    state.serverErrorCount += 1;
    state.errors.unshift({
      occurredAt: new Date().toISOString(),
      statusCode,
      method,
      path: path.slice(0, PATH_LIMIT),
    });
    if (state.errors.length > ERROR_LIMIT) {
      state.errors.length = ERROR_LIMIT;
    }
    return;
  }
  if (statusCode >= 400) {
    state.clientErrorCount += 1;
    return;
  }
  state.successCount += 1;
}

export function readApiUsage(): ApiUsage {
  return {
    scope: 'process',
    startedAt: state.startedAt,
    totalRequests: state.totalRequests,
    successCount: state.successCount,
    clientErrorCount: state.clientErrorCount,
    serverErrorCount: state.serverErrorCount,
  };
}

export function readApiAccess(): { scope: 'process'; entries: ApplicationError[] } {
  return { scope: 'process', entries: state.access.map((entry) => ({ ...entry })) };
}

export function readRecentErrors(): ApplicationError[] {
  return state.errors.map((error) => ({ ...error }));
}

export function resetPlatformTelemetry(): void {
  state.startedAt = new Date().toISOString();
  state.totalRequests = 0;
  state.successCount = 0;
  state.clientErrorCount = 0;
  state.serverErrorCount = 0;
  state.errors = [];
  state.access = [];
}
