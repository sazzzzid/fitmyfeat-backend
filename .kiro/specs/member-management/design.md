# Design

Existing `POST /members`, `PATCH /members/:id`, `GET /members?q=&status=`, and the membership routes stay. The list response gains `accountStatus`, `tags`, and `branchId`.

`POST /members/:id/activate` sets `active`. `POST /members/:id/deactivate` sets `inactive`. `POST /members/:id/suspend` sets `suspended`. Each returns the profile. A left member receives `Member has left`.

`POST /members/:id/notes` stores `{ body }` of 1 to 1000 characters. `POST /members/:id/documents` accepts multipart field `document`. The file is stored under `storage/member-documents`, outside the public uploads directory. `GET /members/:id/documents/:documentId` streams it. `DELETE` removes the row and the file. A bad file is `Member document must be a file`. An eleventh file is `Document limit reached`.

`GET /members/:id/history` returns `{ events: [{ kind, label, createdAt }] }`, newest 50. Membership events are labeled `assign|renew|switch` plus the product name.

`POST /members/import` accepts `{ members: [{ fullName, contact, notes?, tags? }], allowDuplicateContact? }`. `GET /members/export` returns `text/csv`. Optional `accountStatus` filters both the list and the export.

`POST /members/:id/transfer` accepts `{ branchId }`. No stored branches returns `Branch transfer is not available`. Deleting a branch that still has members returns `Branch has members`.

Tags are at most 10 unique labels of 1 to 40 characters. A bad member value is `Member values are not valid`.
