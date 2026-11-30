# Requirements Document

## Introduction

This phase stores how a gym presents its member app. The user confirmed it on 2026-11-29. Members still have no login.

## Requirements

### Requirement 1: App settings

1. The app SHALL have a name, and optional colors that fall back to the gym configuration.
2. The logo SHALL remain the gym logo.
3. The owner SHALL enable or disable workouts, diet, membership, attendance, announcements, and communication.
4. Workout, diet, membership, and QR settings SHALL be visibility flags. They SHALL NOT change the workout library, diet plans, membership ledger, or the staff attendance routes.

### Requirement 2: Accounts and messages

1. A member who has not left SHALL be enabled for the app until the owner disables that member.
2. Disabling the app SHALL NOT change account status or membership.
3. Announcements SHALL be unpublished until the owner publishes them.
4. Push notifications and member messages SHALL be stored with `delivery: "recorded"` and `sent: false`. No push provider, email, or SMS SHALL be called.
