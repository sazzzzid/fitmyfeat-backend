# Design

## Configuration

`gym_configurations` is one row per gym. `GET /gyms/me/configuration` returns the row, or the defaults when it has not been saved, together with the gym profile fields. `PUT /gyms/me/configuration` accepts any subset of the writable fields.

Colors are `#rrggbb`. Times are `HH:MM`. Facilities are at most 30 unique labels. Settings are at most 20 keys matching `^[a-z0-9_]{1,40}$`, each with a string value of 1 to 200 characters. An empty update or a bad value returns `Gym configuration is not valid`.

`POST /gyms/me/configuration/logo` uses the same image rules as the setup logo and writes the same `logoValue`. The setup route remains locked after `setup_in_progress`.

## Holidays and branches

`POST /gyms/me/holidays` stores a name and `holidayOn` as `YYYY-MM-DD`. A repeated date returns `Holiday date is already used`. `DELETE /gyms/me/holidays/:id` returns `{ deleted: true }`.

`POST /gyms/me/branches` stores a name, address, optional phone, and `isPrimary`. The count is checked against `entitlementsFrom`. A gym with no in-effect subscription has `maxBranches` 0 and receives `Branch limit reached`. `GET /organizations/:id/branches` returns the same branch rows plus `maxBranches`.

An archived gym receives `Gym configuration cannot be changed`.
