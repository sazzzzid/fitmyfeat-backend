# Requirements Document

## Introduction

This phase lets a Super_Admin decide which product modules a SaaS plan includes, and which organizations are exceptions. The ten modules are a fixed catalog. This phase stores that configuration and resolves whether a gym currently has each module. It does not build the attendance, website, trainer, CRM, WhatsApp, or analytics products, and it does not record a payment.

The example Starter, Growth, and Pro columns are a configuration example. They do not rename the existing `basic`, `pro`, and `enterprise` plans. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Module catalog

1. THE Gym_Platform SHALL seed ten modules: Owner Dashboard, Member Management, Attendance, Member App, Gym Website, Trainer Portal, CRM, WhatsApp Automation, Advanced Analytics, and Multi-branch.
2. Each module SHALL start inactive. Activation and deactivation SHALL change `isActive`.
3. Rollout SHALL be `general` or `beta`. A deactivated module SHALL be unavailable to every organization.
4. THE Gym_Platform SHALL NOT add or delete module codes through the API.

### Requirement 2: Plan access and usage limits

1. WHERE the caller has `manage_plans`, WHEN a module is enabled for a plan, THE Gym_Platform SHALL store that grant and an optional usage limit.
2. A usage limit of `null` SHALL mean unlimited. A missing grant SHALL mean the plan does not include the module.
3. Disabling the module for a plan SHALL remove that grant.
4. The plan member, staff, branch, and storage limits from §72 SHALL remain separate from a module usage limit.

### Requirement 3: Organization exceptions and effective access

1. An organization exception SHALL be `allow`, `deny`, or `beta`. `deny` SHALL remove the module. `allow` SHALL grant it even when the plan does not. `beta` SHALL grant a module whose rollout is `beta`.
2. An exception MAY replace the usage limit. A null replacement SHALL mean unlimited.
3. WHILE rollout is `beta`, a plan grant alone SHALL NOT grant the module.
4. A gym with no subscription in effect SHALL NOT receive plan grants. An allow or beta exception SHALL still apply.
5. THE effective read SHALL return the current plan, whether each module is granted, the usage limit, and the source: `plan`, `exception`, `beta`, or `none`.
6. An archived organization SHALL NOT accept an exception write.
