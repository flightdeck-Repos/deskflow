-- Enable uuid-ossp or pgcrypto if needed for UUIDs
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enable btree_gist extension for exclusion constraints on time ranges and UUIDs
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- Create Enums
CREATE TYPE "ResourceType" AS ENUM ('desk', 'room');
CREATE TYPE "BookingStatus" AS ENUM ('confirmed', 'cancelled', 'completed');
CREATE TYPE "AuditAction" AS ENUM ('create', 'cancel', 'override');

-- CreateTable: floors
CREATE TABLE "floors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "building_name" VARCHAR(120) NOT NULL,
    "floor_number" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "layout_svg_url" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "floors_pkey" PRIMARY KEY ("id")
);

-- CreateTable: desks
CREATE TABLE "desks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "floor_id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "x_pos" DECIMAL(10,2) NOT NULL,
    "y_pos" DECIMAL(10,2) NOT NULL,
    "width" DECIMAL(10,2) NOT NULL,
    "height" DECIMAL(10,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_desks_floor" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable: meeting_rooms
CREATE TABLE "meeting_rooms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "floor_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "x_pos" DECIMAL(10,2) NOT NULL,
    "y_pos" DECIMAL(10,2) NOT NULL,
    "width" DECIMAL(10,2) NOT NULL,
    "height" DECIMAL(10,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meeting_rooms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_meeting_rooms_floor" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable: bookings
CREATE TABLE "bookings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" VARCHAR(120) NOT NULL,
    "resource_type" "ResourceType" NOT NULL,
    "resource_id" UUID NOT NULL,
    "floor_id" UUID NOT NULL,
    "booking_date" DATE NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'confirmed',
    "cancellation_reason" VARCHAR(255),
    "cancelled_by" VARCHAR(120),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_bookings_floor" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable: booking_audit_logs
CREATE TABLE "booking_audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "action" "AuditAction" NOT NULL,
    "performed_by" VARCHAR(120) NOT NULL,
    "performed_by_role" VARCHAR(60) NOT NULL,
    "reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_audit_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_booking_audit_logs_booking" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Unique constraints & indexes
CREATE UNIQUE INDEX "uq_desks_floor_code" ON "desks"("floor_id", "code");
CREATE INDEX "idx_desks_floor_id" ON "desks"("floor_id");
CREATE INDEX "idx_meeting_rooms_floor_id" ON "meeting_rooms"("floor_id");
CREATE INDEX "idx_bookings_resource_date" ON "bookings"("resource_id", "booking_date", "status");
CREATE INDEX "idx_bookings_user_date" ON "bookings"("user_id", "booking_date");
CREATE INDEX "idx_bookings_floor_id" ON "bookings"("floor_id");
CREATE INDEX "idx_booking_audit_logs_booking_id" ON "booking_audit_logs"("booking_id");

-- Concurrency overlap exclusion constraint for confirmed bookings on the same resource and date
-- Prevents overlapping intervals [start_time, end_time) when status is confirmed
ALTER TABLE "bookings"
ADD CONSTRAINT "no_overlapping_confirmed_bookings"
EXCLUDE USING gist (
    "resource_id" WITH =,
    "booking_date" WITH =,
    tsrange(
        ("booking_date" + "start_time"::time),
        ("booking_date" + "end_time"::time),
        '[)'
    ) WITH &&
)
WHERE ("status" = 'confirmed');
