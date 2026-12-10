ALTER TABLE "members" DROP CONSTRAINT "members_image_value_shape";

ALTER TABLE "members" ADD CONSTRAINT "members_image_value_shape" CHECK (
  "image_value" IS NULL
  OR "image_value" ~ '^/uploads/member-images/[0-9a-f-]{36}\.(png|jpg|webp|gif)$'
);
