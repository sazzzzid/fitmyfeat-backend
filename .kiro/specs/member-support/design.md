# Design: Member support and communication

Routes live under `/member-support`. They do not use `/support`, which remains the platform desk.

A ticket kind is `complaint` or `request`. Priority is `low`, `normal`, or `high`. Status moves from `open` to `in_progress` or `closed`. `resolved` is set only by the resolve route, which stores the resolution and the time. `resolved` and `closed` are terminal.

Feedback is a rating from 1 to 5 with a comment. Reviewing it once sets status `reviewed`. This is separate from platform customer feedback and from workout trainer feedback.

A trainer message requires an enabled staff member whose title is `trainer`. `delivery` is always `recorded` and `sent` is always false. No email, SMS, or push is sent.

A gym notice starts unpublished. Publishing it only changes the stored flag. It is separate from platform announcements and member-app announcements.
