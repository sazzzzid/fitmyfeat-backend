# Requirements Document

## Introduction

This phase stores gym enquiries, their stage, and the interactions that follow. The user confirmed it on 2026-11-29.

## Requirements

### Requirement 1: Enquiries

1. A lead SHALL have a name, a contact, and a source of `manual`, `website`, or `walk_in`.
2. A public form SHALL create a `website` lead only when the gym subdomain is active and the gym is active.
3. A lead SHALL be in one stage: `new`, `contacted`, `trial`, `converted`, or `lost`.
4. A lost lead SHALL store a reason. A converted lead MAY point at an existing member.

### Requirement 2: Follow-up

1. An open lead SHALL accept a follow-up date and note. Completing it SHALL mark that row done.
2. An open lead SHALL accept a trial date and a later status of scheduled, attended, missed, or cancelled.
3. Assignment SHALL point at one enabled staff account of the same gym, or clear that assignment.
4. History SHALL list the enquiry, stage changes, assignment, follow-ups, trials, and notes.
5. The conversion report and gym overview SHALL count converted leads. No message SHALL be sent.
