# Requirements Document

## Introduction

This phase lets a platform operator handle gym support and publish customer-success content. It does not send email or SMS. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Tickets

1. A ticket SHALL belong to one gym and store a subject, body, priority, and status.
2. Priority SHALL be low, normal, high, or urgent. The default is normal.
3. Status SHALL move through open, assigned, waiting, resolved, and closed. `assigned` SHALL be set only by assigning a person.
4. The assignee SHALL be a user whose role has support access or platform access.
5. An internal note SHALL be stored on the ticket and marked internal.

### Requirement 2: Organization context

1. THE support history read SHALL return the latest audit rows for that gym.
2. THE paged organization history SHALL remain `GET /organizations/:id/history`.
3. Onboarding SHALL record account, profile, subscription, staff, and website as pending or done.
4. An onboarding change SHALL NOT change the gym status.

### Requirement 3: Customer success content

1. Announcements and release notes SHALL start as drafts and become published.
2. A platform notification SHALL be stored with delivery `recorded` and `sent: false`.
3. A knowledge article SHALL have a unique code and a draft or published status.
4. Feedback SHALL store a rating from 1 to 5. `new` may become reviewed or archived. `reviewed` may become archived.
5. Every route SHALL require `review_gyms`.
