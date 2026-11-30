# Requirements Document

## Introduction

This phase lets a gym owner maintain the gym's public details, branding, hours, holidays, facilities, policies, custom settings, and branches after setup. The locked setup routes stay locked. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Configuration

1. THE configuration SHALL store a phone, public email, opening time, closing time, primary color, accent color, policies, facilities, and string settings.
2. THE response SHALL also show the existing gym name, description, contact, email, address, map URL, timing, and logo path.
3. A configuration logo upload SHALL replace the gym logo and SHALL be allowed after setup.
4. `PATCH /gyms/me/profile` and `POST /gyms/me/logo` SHALL stay limited to `setup_in_progress`.

### Requirement 2: Holidays and branches

1. A holiday SHALL have one date per gym.
2. A branch SHALL have a name and address.
3. THE number of branches SHALL NOT exceed the in-effect plan `maxBranches`. Zero means no branches. Null means unlimited.
4. `GET /organizations/:id/branches` SHALL return the stored branches and `maxBranches`.

### Requirement 3: Access

1. Changes SHALL require `manage_gym_setup`.
2. An archived gym SHALL NOT be changed.
