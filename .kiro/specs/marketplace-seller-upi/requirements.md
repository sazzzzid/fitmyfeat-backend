# Gym seller profile and UPI setup

The gym is the seller. Members pay the gym directly. This phase does not add a payment gateway.

The owner saves a seller profile and a UPI QR image. UPI reservations are accepted only when that profile is active. A UPI id change does not rewrite instructions already stored on a reservation. A payment to a different UPI id opens a reconciliation case and leaves the stored instructions in place.

The profile never accepts a UPI PIN, an OTP, or card details. The QR file and payment proofs are stored separately, and proofs are not public.