# Design

`POST /classes` accepts `{ name, description?, capacity, trainerId? }` and is 201. Capacity is an integer from 1 to 100. `PATCH /classes/:id` changes any of those fields plus `active`. `trainerId: null` clears the trainer. A receptionist is `Staff is not a trainer`. A disabled trainer is `Staff account is disabled`.

`PUT /classes/:id/schedule` replaces the week with `{ slots: [{ weekday, starts, ends }] }`. Weekday is 0 through 6. Times are `HH:MM` and the end is later than the start. An empty array clears the schedule. The same weekday and start time cannot be repeated. The class response includes `slots`.

`GET /class-sessions?day=YYYY-MM-DD` creates the missing sessions for active classes and returns `{ day, sessions }`. A session is `{ id, className, sessionOn, starts, ends, capacity, trainer, approved, waiting }`. `approved` counts bookings in `approved`, `attended`, or `missed`.

`POST /class-sessions/:id/bookings` accepts `{ memberId }` and is 201. The status is `requested` or `waiting`. A second open booking is `Booking is already recorded`. A left, inactive, or suspended member is rejected. An inactive class is `Class is not active`.

`POST /class-bookings/:id/approve` is 200. A full class is `Class is full`. `POST /class-bookings/:id/cancel` is 200. Attended and missed bookings are `Booking cannot be cancelled`. `PATCH /class-bookings/:id` accepts `{ status: "attended" | "missed" }` only for a seated booking.

`GET /classes/reports?from=&to=` covers at most 31 days and returns `{ from, to, sessionCount, bookingCount, attendedCount, classes }`. `GET /gym/overview` sets `classes.recorded` to true. `upcoming` lists up to 10 labels, `Name · YYYY-MM-DD HH:MM`, from active slots in the next seven days. A bad value is `Class values are not valid`. A gym that is not active is `Class management requires an active gym`.
