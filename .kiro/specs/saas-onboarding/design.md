# Design

## Derived stages

`GET /onboarding` reads gyms, owners, subscriptions, plan modules, module exceptions, websites, and successful logins. It does not write. `complete=true` or `complete=false` filters the gym list. Unassigned owners are omitted when `complete=true`.

The summary counts every non-archived gym plus owners who have no gym. `incomplete` includes those owners. `active` counts gyms whose nine stages are all done.

`GET /onboarding/:id` returns one gym, including an archived gym. An unknown id returns `Organization was not found`.

## Stage facts

Registration, organization, and owner are true for every gym because a gym has an owner account. An owner with no gym has registration and owner done, and organization not done, so the stage is organization.

Plan uses the in-effect subscription when one exists, otherwise the newest assigned subscription. Assigned statuses are trialing, active, pending payment, and suspended. Features are done when that plan has any `plan_modules` row or the gym has any module exception. Subdomain is the stored label, whether or not it is activated. Login is any successful `user_logins` row for the owner. Setup is any status other than `setup_in_progress`. Active is status `active`.

The manual checklist at `PUT /support/organizations/:id/onboarding` is not this pipeline. Creating the organization, assigning the plan, granting modules, assigning the subdomain, and activating the gym stay on their existing routes.
