-- Classes, workout and diet, inventory and equipment, and the member app were removed.
-- Their create migrations were deleted, so a new database never has these tables.
-- A database that already applied them drops them here. Children come before parents.

DROP TABLE IF EXISTS "class_bookings";
DROP TABLE IF EXISTS "class_sessions";
DROP TABLE IF EXISTS "class_slots";
DROP TABLE IF EXISTS "fitness_classes";

DROP TABLE IF EXISTS "member_workouts";
DROP TABLE IF EXISTS "workout_exercises";
DROP TABLE IF EXISTS "workout_templates";
DROP TABLE IF EXISTS "exercises";
DROP TABLE IF EXISTS "member_diets";
DROP TABLE IF EXISTS "diet_items";
DROP TABLE IF EXISTS "diet_templates";
DROP TABLE IF EXISTS "member_progress";
DROP TABLE IF EXISTS "trainer_feedback";

DROP TABLE IF EXISTS "purchases";
DROP TABLE IF EXISTS "stock_movements";
DROP TABLE IF EXISTS "inventory_items";
DROP TABLE IF EXISTS "suppliers";
DROP TABLE IF EXISTS "maintenance_schedules";
DROP TABLE IF EXISTS "equipment_repairs";
DROP TABLE IF EXISTS "equipment";

DROP TABLE IF EXISTS "app_messages";
DROP TABLE IF EXISTS "app_notifications";
DROP TABLE IF EXISTS "app_announcements";
DROP TABLE IF EXISTS "member_app_access";
DROP TABLE IF EXISTS "member_apps";

-- These migrations no longer exist in prisma/migrations.
DELETE FROM "_prisma_migrations"
WHERE "migration_name" IN (
  '20261129300000_workout_diet',
  '20261129320000_classes',
  '20261129340000_member_app',
  '20261129360000_inventory'
);
