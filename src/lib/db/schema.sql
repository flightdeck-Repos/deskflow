-- PostgreSQL Database Schema for DeskFlow (users, floors, desks, rooms)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Table: users
CREATE TABLE IF NOT EXISTS "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "role" VARCHAR(30) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_users_email" UNIQUE ("email")
);

-- Table: floors
CREATE TABLE IF NOT EXISTS "floors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(50) NOT NULL,
    "level" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 0,
    "building_name" VARCHAR(120),
    "floor_number" INTEGER,
    "layout_svg_url" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "floors_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_floors_level" UNIQUE ("level")
);

-- Table: desks
CREATE TABLE IF NOT EXISTS "desks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "floor_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "zone" VARCHAR(50),
    "status" VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    "x_pos" DECIMAL(10,2) DEFAULT 0.0,
    "y_pos" DECIMAL(10,2) DEFAULT 0.0,
    "width" DECIMAL(10,2) DEFAULT 40.0,
    "height" DECIMAL(10,2) DEFAULT 40.0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_desks_floor" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "uq_desks_code" UNIQUE ("code")
);

-- Table: rooms
CREATE TABLE IF NOT EXISTS "rooms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "floor_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "room_type" VARCHAR(50) NOT NULL DEFAULT 'MEETING',
    "x_pos" DECIMAL(10,2) DEFAULT 0.0,
    "y_pos" DECIMAL(10,2) DEFAULT 0.0,
    "width" DECIMAL(10,2) DEFAULT 100.0,
    "height" DECIMAL(10,2) DEFAULT 100.0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_rooms_floor" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS "idx_desks_floor_id" ON "desks"("floor_id");
CREATE INDEX IF NOT EXISTS "idx_rooms_floor_id" ON "rooms"("floor_id");
CREATE INDEX IF NOT EXISTS "idx_users_role" ON "users"("role");
