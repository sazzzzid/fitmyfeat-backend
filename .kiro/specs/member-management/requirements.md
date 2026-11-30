# Requirements Document

## Introduction

This phase extends the existing member records with account status, tags, notes, documents, history, import, export, and branch transfer. Create, edit, search, and membership assignment already exist and stay. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Account and profile

1. A member SHALL have account status `active`, `inactive`, or `suspended`. New members are `active`.
2. Activate, deactivate, and suspend SHALL change only that status. They SHALL NOT set or clear `leftAt`.
3. Tags SHALL be stored on create and update and SHALL filter the member list.
4. `GET /members/:id` SHALL return the profile, membership, tags, branch, documents, and note entries.
5. Create SHALL require one PNG, JPEG, WEBP, or GIF image of at most 2,000,000 bytes. The stored path is `imageValue`. Edit SHALL replace that image when a new file is sent and SHALL keep the stored image when no file is sent. Import SHALL leave `imageValue` empty.
6. Search SHALL keep using `q` on name and contact. `status` SHALL keep its membership meaning.

### Requirement 2: Notes, documents, and history

1. An internal note SHALL be a separate entry from the profile `notes` field.
2. A document SHALL be a PDF, PNG, JPEG, or WEBP of at most 2,000,000 bytes, at most 10 per member, and SHALL be downloaded only through an authenticated route.
3. History SHALL combine registration, leaving, membership actions, and the new status, note, document, and transfer events. It SHALL NOT include payment amounts.

### Requirement 3: Import, export, and transfer

1. Import SHALL accept 1 to 100 members in one transaction and SHALL use the existing contact and `maxMembers` rules.
2. Export SHALL return CSV for members who have not left, capped at 1000 rows, without paise.
3. Transfer SHALL require the gym to have at least one stored branch and SHALL set the member's branch. A branch with members SHALL NOT be deleted.
