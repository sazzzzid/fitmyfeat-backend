# Requirements Document

## Introduction

This phase stores one platform-wide configuration for the SaaS. Provider secrets, the process environment, and the JWT lifetime stay outside that record. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Settings record

1. THE Gym_Platform SHALL keep one settings row.
2. THE row SHALL store the platform name, support email, web URL, app URL, and a staging or production label.
3. THE row SHALL store registration, session, OTP, email, SMS, notification, storage, API, rate-limit, maintenance, locale, time zone, and branding values.
4. A settings response SHALL NOT include a provider secret.
5. A settings response SHALL include the process environment name, whether an email secret is configured, and the live access-token lifetime in minutes.

### Requirement 2: Enforcement

1. WHEN maintenance is on, THE Gym_Platform SHALL reject requests other than health, sign-in, and an authenticated Super_Admin.
2. WHEN registration is closed, THE Gym_Platform SHALL reject public registration.
3. WHEN a token carries a session id and a session age is configured, THE Gym_Platform SHALL reject that session after the configured minutes.
4. A rate limit of zero SHALL NOT reject requests. A positive limit SHALL reject the next request in the same minute.
5. WHEN the settings table is missing, THE Gym_Platform SHALL leave registration, sessions, and maintenance open.

### Requirement 3: Access

1. Reading and updating settings SHALL require `manage_roles`.
2. An empty update, an unknown time zone, and a value outside its range SHALL be rejected.
