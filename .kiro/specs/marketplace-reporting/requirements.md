# Marketplace reporting, audit, and notifications

Super Admin and the gym owner can read marketplace counts. The owner report keeps the reservation advance, the counter balance, the outstanding balance, and the product sale value as separate numbers. A payment is not added into the sale value.

The audit read returns actor, gym, entity, action, old value, new value, reason, and time. Older rows can omit the entity id and the values.

Notifications are stored records for the owner dashboard and the Super Admin dashboard. They are not push, SMS, WhatsApp, or email. A subscription that ends within 7 days is recorded when the notification list is read. There is no scheduler.

Member catalog, reservation, payment, pickup, request, cancellation, and complaint operations are not exposed without sign-in. This phase does not add a public member route.
