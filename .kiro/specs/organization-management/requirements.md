# Requirements Document

## Introduction

This phase adds Super Admin organization management for the existing Gym. A Super_Admin with `review_gyms` can onboard a gym for an existing owner, list and search gyms, edit tenant details, read a profile, verify the stored information, assign a different owner, and move the gym through the lifecycle below.

The user confirmed this phase on 2026-11-29. Revenue stays out of these responses.

- No new Permission is added.
- One owner still has at most one gym.
- The owner setup flow is unchanged. An owner still cannot edit a gym after `setup_in_progress`.
- `POST /gyms/:id/activate` is unchanged.
- Branch records are not stored. The branch overview returns an empty list and the current `maxBranches` entitlement.

## Requirements

### Requirement 1: List, profile, and search

1. WHERE the caller has `review_gyms`, WHEN organizations are requested, THE Gym_Platform SHALL return gyms except those whose status is `archived`, ordered by name then identifier.
2. A status filter SHALL return only that status, including `archived`. A verified filter SHALL keep verified or unverified gyms. A search string SHALL match gym name or owner email, ignoring ASCII case.
3. WHEN one organization is requested, THE Gym_Platform SHALL return its gym fields, status, owner email, owner display name, and the verification and lifecycle times.
4. IF the caller lacks `review_gyms`, THEN THE Gym_Platform SHALL reject the read with the existing permission error.

### Requirement 2: Create, edit, and assign owner

1. WHERE the caller has `review_gyms`, WHEN an organization is created for an existing `Gym_Owner` who has no gym, THE Gym_Platform SHALL store one gym in `setup_in_progress` with the submitted name, address, contact, and timing.
2. IF the email is not a `Gym_Owner`, or that owner already has a gym, THEN THE Gym_Platform SHALL reject the create and SHALL store nothing.
3. WHEN an organization that is not archived is edited, THE Gym_Platform SHALL update only the submitted gym fields and SHALL NOT change the status.
4. WHEN a new owner is assigned, that account SHALL be a `Gym_Owner` without a gym. The previous owner no longer has this gym.
5. An archived organization SHALL reject edit and owner assignment.

### Requirement 3: Lifecycle and verification

1. THE Gym_Platform SHALL allow only these new transitions: `pending` to `active`, `active` to `inactive`, `active` to `suspended`, `inactive` or `suspended` or `archived` to `active`, and `inactive` to `archived`.
2. Activate SHALL set `activatedAt` when the gym first becomes active through this action. Archive SHALL set `archivedAt`. Restore SHALL clear `archivedAt`.
3. Verify SHALL require the five setup fields and SHALL set `verifiedAt` without changing status. Unverify SHALL clear `verifiedAt`.
4. A gym that is not `active` SHALL stay blocked from member, staff, subscription, finance, and communication actions.

### Requirement 4: History and branches

1. Each successful create, edit, owner assignment, status change, verify, and unverify SHALL append one audit row for that gym. A rejected change SHALL append nothing.
2. History SHALL return those rows newest first, with the action, actor email, and detail. It SHALL NOT return a password or a password hash.
3. Branch overview SHALL return no branch rows and the `maxBranches` value from the subscription in effect. No branch table is added.
