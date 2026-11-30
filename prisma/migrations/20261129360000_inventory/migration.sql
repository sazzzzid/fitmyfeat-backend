CREATE TABLE "equipment" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'available',
    "location" TEXT,
    "serial" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "maintenance_schedules" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "every_days" INTEGER NOT NULL,
    "next_due" DATE NOT NULL,
    CONSTRAINT "maintenance_schedules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "equipment_repairs" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "repaired_on" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "cost_paise" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "equipment_repairs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "supplier_id" UUID,
    "name" TEXT NOT NULL,
    "sku" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'pcs',
    "on_hand" INTEGER NOT NULL DEFAULT 0,
    "reorder_at" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "purchases" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "purchased_on" DATE NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "equipment_gym_id_category_idx" ON "equipment"("gym_id", "category");
CREATE INDEX "maintenance_schedules_equipment_id_next_due_idx" ON "maintenance_schedules"("equipment_id", "next_due");
CREATE INDEX "equipment_repairs_equipment_id_repaired_on_idx" ON "equipment_repairs"("equipment_id", "repaired_on");
CREATE INDEX "suppliers_gym_id_idx" ON "suppliers"("gym_id");
CREATE UNIQUE INDEX "inventory_items_gym_id_sku_key" ON "inventory_items"("gym_id", "sku");
CREATE INDEX "inventory_items_gym_id_idx" ON "inventory_items"("gym_id");
CREATE INDEX "stock_movements_item_id_created_at_idx" ON "stock_movements"("item_id", "created_at");
CREATE INDEX "purchases_gym_id_purchased_on_idx" ON "purchases"("gym_id", "purchased_on");

ALTER TABLE "equipment" ADD CONSTRAINT "equipment_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_repairs" ADD CONSTRAINT "equipment_repairs_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "equipment" ADD CONSTRAINT "equipment_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80
    AND "category" IN ('cardio', 'strength', 'free_weights', 'machines', 'accessories', 'other')
    AND "status" IN ('available', 'in_use', 'maintenance', 'retired')
    AND ("location" IS NULL OR char_length("location") BETWEEN 1 AND 80)
    AND ("serial" IS NULL OR char_length("serial") BETWEEN 1 AND 40)
);

ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80 AND "every_days" BETWEEN 1 AND 365
);

ALTER TABLE "equipment_repairs" ADD CONSTRAINT "equipment_repairs_shape" CHECK (
    char_length("note") BETWEEN 1 AND 300
    AND ("cost_paise" IS NULL OR "cost_paise" BETWEEN 0 AND 100000000)
);

ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80
    AND ("phone" IS NULL OR char_length("phone") BETWEEN 1 AND 40)
    AND ("email" IS NULL OR char_length("email") BETWEEN 3 AND 80)
);

ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80
    AND ("sku" IS NULL OR "sku" ~ '^[A-Z0-9-]{1,40}$')
    AND char_length("unit") BETWEEN 1 AND 20
    AND "on_hand" BETWEEN 0 AND 1000000
    AND "reorder_at" BETWEEN 0 AND 1000000
);

ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_shape" CHECK (
    "kind" IN ('adjustment', 'purchase')
    AND "delta" BETWEEN -100000 AND 100000
    AND "delta" <> 0
    AND char_length("note") BETWEEN 1 AND 200
);

ALTER TABLE "purchases" ADD CONSTRAINT "purchases_shape" CHECK (
    "quantity" BETWEEN 1 AND 100000
    AND "amount_paise" BETWEEN 0 AND 100000000
    AND ("note" IS NULL OR char_length("note") BETWEEN 1 AND 200)
);
