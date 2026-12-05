# Marketplace architecture

The marketplace remains part of this backend. The proposed entity names map to the tables already created for marketplace control, the add-on, the seller profile, the catalog, inventory, reservations, manual UPI verification, counter pickup, requests, complaints, and reporting.

Do not create a parallel marketplace schema. Do not add the proposed permission names. Gym staff do not receive marketplace access. Super Admin can read a gym payment and its proof, but cannot approve, reject, or edit it.

Payment proofs and request images stay private. They are not served from `/uploads`.
