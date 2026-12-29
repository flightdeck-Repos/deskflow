-- Create WaitlistStatus enum
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WaitlistStatus') THEN
        CREATE TYPE "WaitlistStatus" AS ENUM ('waiting', 'notified', 'claimed', 'expired', 'cancelled');
    END IF;
END $$;

-- CreateTable: waitlist_entries
CREATE TABLE IF NOT EXISTS "waitlist_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "desk_id" UUID NOT NULL,
    "user_id" VARCHAR(120) NOT NULL,
    "booking_date" DATE NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'waiting',
    "notified_at" TIMESTAMPTZ(6),
    "hold_expires_at" TIMESTAMPTZ(6),
    "claimed_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by" VARCHAR(120),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_waitlist_entries_desk" FOREIGN KEY ("desk_id") REFERENCES "desks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "chk_waitlist_entries_status" CHECK ("status" IN ('waiting', 'notified', 'claimed', 'expired', 'cancelled'))
);

-- CreateTable: waitlist_settings
CREATE TABLE IF NOT EXISTS "waitlist_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hold_duration_minutes" INTEGER NOT NULL DEFAULT 15,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(120),

    CONSTRAINT "waitlist_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_waitlist_hold_duration_range" CHECK ("hold_duration_minutes" >= 5 AND "hold_duration_minutes" <= 60)
);

-- Composite indexes for FIFO querying, employee dashboard queries, and expiration checks
CREATE INDEX IF NOT EXISTS "idx_waitlist_desk_date_status" ON "waitlist_entries"("desk_id", "booking_date", "status", "created_at");
CREATE INDEX IF NOT EXISTS "idx_waitlist_user_status" ON "waitlist_entries"("user_id", "status");
CREATE INDEX IF NOT EXISTS "idx_waitlist_expiry" ON "waitlist_entries"("status", "hold_expires_at");

-- Insert default waitlist setting row if none exists
INSERT INTO "waitlist_settings" ("hold_duration_minutes")
SELECT 15
WHERE NOT EXISTS (SELECT 1 FROM "waitlist_settings");
