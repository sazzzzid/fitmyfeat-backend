# Tasks

Source: `requirements.md` and `design.md` in this folder. Do not add a route, a permission, or a client field for either code.

- [x] 1. Add the columns
  - Add `gymCode` and `memberCode` to the Prisma models from the design.
  - Create one new migration with the unique keys, the two `CHECK`s, and the backfill. Existing UUIDs and `attendance_code` stay unchanged. Do not edit an older migration.
  - Run `pnpm exec prisma validate` and `pnpm exec prisma generate`.

- [x] 2. Assign a gym code on create
  - Add `allocateGymCode` and use it in `GymsService.create` and `OrganizationsService.create` inside the existing transaction.
  - A `gym_code` collision retries. An `owner_id` collision stays 409 `Gym already exists`. A full code space is 409 `Gym code is not available` and stores nothing.
  - Return `gymCode` from `toGym`, `toProfile`, and `toGymResponse`, and from every other client gym object.

- [x] 3. Assign a member code on create
  - Add `allocateMemberCode` and call it in `createMember` after `lockGymRow`.
  - Use the smallest missing value from `0001` to `9999` for that gym. A full gym is 409 `Member code is not available`.
  - Return `memberCode` from `toMember`. Do not write the code on update, leave, or restore. Do not set `attendanceCode`.
  - `/members/:id` still selects by UUID only.

- [x] 4. Prove the boundaries
  - Two gyms can both have member `0001`. Two gyms cannot share a gym code.
  - A second member in one gym gets `0002`. A create that sends `gymCode` or `memberCode` is rejected and stores nothing.
  - Leave and a member update keep `memberCode`. A gym profile update keeps `gymCode`.
  - Run `pnpm test` and the new e2e coverage against the local test database, not `.env` `DATABASE_URL`.
