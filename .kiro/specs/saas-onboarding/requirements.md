# Requirements Document

## Introduction

This phase lets a Super Admin see where each gym is in the SaaS onboarding pipeline and which setups are incomplete. The stages are derived from records that already exist. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Pipeline

1. THE stages SHALL be registration, organization, owner, plan, features, subdomain, login, setup, and active, in that order.
2. THE current stage SHALL be the first stage that is not done.
3. A gym SHALL be complete only when every stage is done.
4. A registered owner without a gym SHALL appear at the organization stage.
5. Archived gyms SHALL stay off the list and remain readable by id.

### Requirement 2: Facts

1. Plan SHALL be done when a trialing, active, pending-payment, or suspended subscription exists.
2. Features SHALL be done when that plan has a module grant or the gym has a module exception.
3. Subdomain SHALL be done when a subdomain label is stored.
4. Login SHALL be done when the owner has a successful sign-in.
5. Setup SHALL be done when the gym is no longer `setup_in_progress`. Active SHALL be done when the gym status is `active`.

### Requirement 3: Access

1. Reading the pipeline SHALL require `review_gyms`.
2. This module SHALL NOT create a gym, assign a plan, or change a gym status.
