# Gym and Member Codes Design

## Scope

Add `gymCode` on `Gym` and `memberCode` on `Member`. Both are four-character digit strings. `Gym.id` and `Member.id` stay UUIDs. Routes stay on those UUIDs. `attendanceCode` is not used and is not set by member create.

No new permission, route, or package. The request body does not gain either field. `ValidationPipe` already rejects an unknown `gymCode` or `memberCode`.

## Storage

One new migration. Do not edit an older migration.

| Column | Model field | Rules |
| --- | --- | --- |
| `gyms.gym_code` | `gymCode` | `text`, not null, unique |
| `members.member_code` | `memberCode` | `text`, not null |

`CHECK` constraints: `gym_code` matches `^[0-9]{4}$`. `member_code` matches `^[0-9]{4}$` and is not `0000`. Unique `(gym_id, member_code)`.

The migration assigns codes to rows that already exist, then sets the columns not null. Existing UUIDs, `attendance_code`, and every other column stay as they are. Gym codes in the backfill are distinct. Member codes restart at `0001` inside each gym, ordered by `created_at` then `id`.

## Gym code

`allocateGymCode` in `src/modules/gyms/gym-code.ts` picks the smallest unused value from `0001` through `9999`. `0000` is not issued. The create transaction retries when the unique violation is the `gym_code` constraint. A unique violation on `owner_id` stays 409 `Gym already exists`. When no code from `0001` through `9999` remains, the create throws 409 `Gym code is not available` and rolls back. No gym and no feature-permission rows are stored.

Both creates call it inside the transaction they already use:

- `GymsService.create`
- `OrganizationsService.create`

No profile, setup, logo, or organization edit writes `gymCode`.

## Member code

`allocateMemberCode` in `src/modules/members/member-code.ts` runs inside the transaction `createMember` already opens, after `lockGymRow`. The lock makes two creates for one gym take different codes. It loads the codes already stored for that gym and picks the smallest integer from 1 through 9999 that is missing, formatted to four digits. When none remain, it throws 409 `Member code is not available` and stores no member.

Leave, restore, and member update do not write `memberCode`.

## Responses

Add `gymCode` to `GymResponse` and `toGym`, to `toProfile`, and to `toGymResponse` in the staff module. Add it to any other object built from a `Gym` row that is returned to a client. The value is the stored string.

Add `memberCode` to `MemberResponse` and `toMember`. Lists, detail, create, and update return it. `/members/:id` still looks up the UUID. A member code in that path does not match a member.

## What does not change

- Authorization still uses the session and the UUID.
- No lookup route by either code.
- `attendanceCode` stays null on member create.
- Permissions and gym feature switches stay as they are.
