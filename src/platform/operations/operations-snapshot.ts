import os from 'node:os';
import { readApiUsage, readRecentErrors } from '../../infrastructure/telemetry/platform-telemetry.js';

export function apiSnapshot() {
  return {
    status: 'up' as const,
    scope: 'process' as const,
    uptimeSeconds: Math.floor(process.uptime()),
    usage: readApiUsage(),
  };
}

export function serverSnapshot() {
  const memory = process.memoryUsage();
  return {
    scope: 'process' as const,
    sampledAt: new Date().toISOString(),
    cpuCount: os.cpus().length,
    loadAverage: os.loadavg().map((value) => Number(value.toFixed(2))),
    memory: {
      totalBytes: os.totalmem(),
      freeBytes: os.freemem(),
      processRssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed,
    },
    uptimeSeconds: Math.floor(process.uptime()),
  };
}

export function errorSnapshot() {
  return { recent: readRecentErrors() };
}
