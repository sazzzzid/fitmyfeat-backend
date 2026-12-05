# Marketplace inventory

Available stock is stock on hand minus units held by reserved or paid reservations. A new reservation cannot take a unit that is already held. Stock on hand never goes negative and never drops below the reserved quantity.

Every stock change is an append-only movement with the actor, time, quantity before, quantity after, reserved quantity before and after, and a reason. Movements are not edited or deleted. A repeated manual request with the same idempotency key is stored once.