# Requirements Document

## Introduction

This phase stores a gym's exercises, workout plans, diet plans, member progress, and trainer feedback. The user confirmed it on 2026-11-29.

## Requirements

### Requirement 1: Library and templates

1. An exercise SHALL have a name, one category from the fixed list, optional instructions, and optional media.
2. Media SHALL be a PNG, JPEG, WEBP, MP4, or WEBM of at most 2,000,000 bytes, downloaded only through an authenticated route.
3. A workout template SHALL list exercises with sets, reps, and rest.
4. A diet template SHALL list meals with a name and a portion.

### Requirement 2: Assignment and monitoring

1. A member SHALL have at most one current workout and one current diet.
2. The workout assignment SHALL include one or more weekdays from 0 to 6.
3. Progress SHALL store a date and a body weight in grams. The same date SHALL update the existing row.
4. Feedback SHALL be readable by member view access. A gym owner MAY write it for any member. A trainer MAY write it only for an assigned member.
