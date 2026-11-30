# Design

`POST /leads` accepts `{ fullName, contact, source, note? }`. Source is `manual`, `website`, or `walk_in`. `POST /website-enquiries` is public and accepts `{ subdomain, fullName, contact, note? }`. The subdomain must be active on an active gym. Otherwise the response is `Website was not found`. A created lead starts at stage `new`.

`GET /leads` returns the newest 100 as `{ leads }`. Optional `stage` and `source` filters. Each row includes `assignee` or null and `nextFollowUp` as `YYYY-MM-DD` or null. `GET /leads/:id` adds `followUps` and `trials`.

`PATCH /leads/:id` changes the name, contact, or stage. Stage `lost` requires `lostReason` of 1–200 characters. Stage `converted` may include `memberId`. Any other stage clears the reason and the member link. A missing member is `Member was not found`.

`PUT /leads/:id/assignee` accepts `{ staffId }` or `{ staffId: null }`. The staff account must belong to the gym. A disabled account is `Staff account is disabled`.

`POST /leads/:id/notes` accepts `{ body }`. `POST /leads/:id/follow-ups` accepts `{ dueOn, note }` and is 201. `POST /lead-follow-ups/:id/complete` returns `{ id, status: "done" }`. A second completion is `Follow-up is already complete`. `POST /leads/:id/trials` accepts `{ trialOn, note? }`. `PATCH /lead-trials/:id` sets `status` to `scheduled`, `attended`, `missed`, or `cancelled`.

A converted or lost lead rejects a new note, follow-up, trial, or assignment with `Lead is closed`. `GET /leads/:id/history` returns `{ events: [{ kind, label, createdAt }] }`.

`GET /leads/reports/conversion` returns `{ total, converted, conversionPercent, byStage, bySource }`. `GET /gym/overview` sets `leads.recorded` to true. `enquiries` counts leads that are not converted or lost. `conversions` counts converted leads. No reminder is delivered.
