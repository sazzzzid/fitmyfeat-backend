# Requirements Document

## Introduction

This phase lets a Super_Admin manage platform roles above the existing gym-owner and gym-staff accounts. `Super_Admin`, `Gym_Owner`, and `Gym_Staff` remain the built-in account roles. Their locked permissions stay locked. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Platform roles

1. THE Gym_Platform SHALL seed Platform Admin, Technical Admin, Onboarding Admin, Support Admin, and Read-only Admin beneath Super Admin.
2. A platform role SHALL store a rank, an optional parent, platform access, support access, and privileged access.
3. A parent SHALL outrank the role. A role SHALL NOT be its own ancestor.
4. Support access and privileged access SHALL NOT both be set.
5. Built-in roles SHALL NOT be deleted, re-ranked, or re-parented. A role with users or child roles SHALL NOT be deleted.

### Requirement 2: Permissions and groups

1. Permission groups SHALL be platform operations, customer support, technical operations, gym onboarding, read only, and privileged access.
2. Applying a group SHALL enable that group's permissions on the role.
3. `manage_roles` and `manage_platform_finance` SHALL be privileged. A role that is not privileged SHALL NOT receive them.
4. Replacing a group's permissions SHALL accept only existing permission names.

### Requirement 3: Audit

1. Creating, updating, deleting, changing a permission, and applying a group SHALL write an audit row for the role.
2. Replacing a group's permissions SHALL write an audit row for the group.
3. The audit read SHALL return the actor email and SHALL NOT return a password or token.
