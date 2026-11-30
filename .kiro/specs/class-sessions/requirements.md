# Requirements Document

## Introduction

This phase stores fitness classes, their weekly times, and the bookings for each session. The user confirmed it on 2026-11-29.

## Requirements

### Requirement 1: Classes

1. A class SHALL have a name and a capacity from 1 to 100.
2. A class MAY have one trainer. The trainer SHALL be an enabled staff account with title `trainer`.
3. A weekly schedule SHALL replace the previous slots. Each slot SHALL have a weekday and a start time earlier than the end time.
4. Listing a day SHALL create a session for each active slot on that weekday.

### Requirement 2: Bookings

1. A booking SHALL start as `requested` while an approved seat remains, and as `waiting` when the approved seats fill the capacity.
2. Approving a booking SHALL fail when the class is full. Cancelling SHALL not approve the next waiting member.
3. Participation SHALL be `attended` or `missed`, and only after the booking is approved.
4. A member SHALL have one booking that is not cancelled for a session.
5. The report SHALL count sessions, bookings that are not cancelled, and attended bookings. No message SHALL be sent.
