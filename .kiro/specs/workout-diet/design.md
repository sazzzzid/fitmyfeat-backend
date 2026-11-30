# Design

Exercise categories are `chest`, `back`, `legs`, `shoulders`, `arms`, `core`, `cardio`, and `full_body`. `GET /exercises?category=` lists them. `POST /exercises` and `PATCH /exercises/:id` store the name, category, and instructions. `POST /exercises/:id/media` accepts multipart field `media`. `GET /exercises/:id/media` streams the private file. The exercise response includes `hasMedia`, `mediaFileName`, and `mediaContentType`, not a public path.

`POST /workout-templates` and `PUT /workout-templates/:id` accept `{ name, notes?, items: [{ exerciseId, sets, reps, restSeconds? }] }`. `GET /workout-templates/:id` returns the exercises in order. Diet routes use `/diet-templates` and items `{ meal, name, portion }`. Meals are `breakfast`, `lunch`, `dinner`, and `snack`.

`PUT /members/:id/workout` accepts `{ templateId, weekdays }`. `GET /members/:id/workout` returns `{ weekdays, template }` and `template` is null when nothing is assigned. Diet assignment is `PUT /members/:id/diet` with `{ templateId }`. Delete either assignment with `DELETE` and `{ deleted: true }`.

`POST /members/:id/progress` accepts `{ recordedOn, weightGrams, note? }`. Weight is 20000 to 300000 grams. `GET /members/:id/progress` returns the newest 30 rows.

`POST /members/:id/feedback` accepts `{ body }`. The owner is stored as author name `Gym owner`. An unassigned trainer receives `Trainer is not assigned`. `GET /members/:id/feedback` returns the newest 20 notes.

A bad value is `Workout values are not valid`. A gym that is not active is `Workout management requires an active gym`.
