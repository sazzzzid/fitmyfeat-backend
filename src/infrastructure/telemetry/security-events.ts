import { Logger } from '@nestjs/common';

export type SecurityEventField = string | number | boolean | null;

export interface SecurityEvent {
  event: string;
  [field: string]: SecurityEventField;
}

type SecurityEventSink = (entry: SecurityEvent) => void;

const logger = new Logger('Security');

const defaultSink: SecurityEventSink = (entry) => {
  logger.warn(JSON.stringify(entry));
};

let sink: SecurityEventSink = defaultSink;

/**
 * Records one security-relevant event as a structured log line. Fields are
 * ids, role names, and outcomes only. Never pass a password, a hash, a
 * token, or an email address.
 */
export function logSecurityEvent(
  event: string,
  fields: Record<string, SecurityEventField> = {},
): void {
  sink({ ...fields, event });
}

/** Test hook. Returns a function that restores the previous sink. */
export function captureSecurityEvents(next: SecurityEventSink): () => void {
  const previous = sink;
  sink = next;
  return () => {
    sink = previous;
  };
}
