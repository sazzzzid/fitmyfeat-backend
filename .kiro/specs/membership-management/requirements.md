# Requirements Document

## Introduction

This phase extends gym membership products and the one membership each member can hold. Assign, renew, switch, freeze, and unfreeze stay. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Plans

1. A product SHALL keep its name, price in paise, duration in days, and active flag.
2. `planInterval` MAY be `monthly`, `quarterly`, or `yearly`, which set the duration to 30, 90, or 365 days.
3. A product MAY store up to 20 benefits and a rules text of at most 2000 characters.
4. Editing a product SHALL NOT change an existing membership snapshot.

### Requirement 2: Changes to a membership

1. Extension SHALL add 1 to 90 days and SHALL NOT store a payment.
2. Upgrade SHALL require the new price to be greater than or equal to the current snapshot price. Downgrade SHALL require it to be less than or equal. Both SHALL use the existing switch payment.
3. A cancellation request SHALL stay `requested` until it is approved or rejected. Approval SHALL end the current period. Rejection SHALL leave the period unchanged.
4. Only one requested cancellation SHALL exist per member.

### Requirement 3: Expiry and history

1. `GET /memberships/expired` SHALL list members who have not left and whose membership period has ended.
2. History SHALL list previous plan payments, extensions, and cancellations. It SHALL NOT edit a payment.
