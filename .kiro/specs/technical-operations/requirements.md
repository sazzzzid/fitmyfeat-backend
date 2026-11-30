# Requirements Document

## Introduction

This phase shows the health of the running API and stores operational records for backups, restores, deployments, and incidents. It does not replace the database or deploy a release. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Live health

1. THE Gym_Platform SHALL report API usage, process CPU count, load average, and memory.
2. THE Gym_Platform SHALL report database reachability, check latency, and the current connection count when available.
3. WHEN Redis is not configured, THE Gym_Platform SHALL report the cache as not configured. WHEN `REDIS_URL` is set, THE Gym_Platform SHALL report the cache as not checked.
4. THE queue report SHALL say that no queue is configured.
5. THE storage report SHALL count local logo files and include the stored upload cap.

### Requirement 2: Logs, jobs, and security

1. Backend error monitoring SHALL return the recent server exceptions already captured for this process.
2. A dashboard user SHALL be able to record a short frontend log line.
3. THE daily reminder job SHALL be listed with its schedule and its latest recorded run.
4. Security monitoring SHALL count invalid, disabled, and locked sign-ins from the last 24 hours and SHALL NOT return a password or hash.

### Requirement 3: Records

1. A backup record SHALL store a label and a status of recorded, verified, or failed.
2. A restore record SHALL be created only with the confirmation `RESTORE`. Completing or rejecting it SHALL NOT run a database command. The response SHALL include `executed: false`.
3. A deployment record SHALL store staging or production and a version. The response SHALL include `deployed: false`.
4. An incident SHALL open and then resolve. A resolved incident SHALL NOT resolve again.
5. Reads and frontend log lines SHALL require `view_dashboard`. Backup, restore, deployment, and incident changes SHALL require `manage_roles`.
