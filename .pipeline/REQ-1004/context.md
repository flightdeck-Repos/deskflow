# context.md for REQ-1004

From flightdeck-Repos/deskflow at 9ff49f7769.

## Edit

- `prisma/schema.prisma`: Add WaitlistEntry and WaitlistSettings data models with enums, relations to Desk, check constraints, and composite indexes for queue queries and expiration tracking.
- `prisma/migrations/`: Folder for new PostgreSQL migration SQL file creating waitlist_entries and waitlist_settings tables, foreign keys to desks, check constraints (hold_duration between 5 and 60 minutes), and composite indexes.
- `src/app.ts`: Mount waitlist API router under both /api/v1/waitlists and /api/waitlists, as well as admin waitlist routes.
- `src/routes/waitlist-router.ts`: New Express router in src/routes/ defining POST /api/v1/waitlists, GET /api/v1/waitlists/me, DELETE /api/v1/waitlists/:id, POST /api/v1/waitlists/:id/claim, GET /api/v1/admin/waitlists, and PUT /api/v1/admin/waitlist-settings.
- `src/services/waitlist-service.ts`: New business logic service in src/services/ for FIFO queue enqueueing, dynamic position calculation, hold window calculation, cancellation, row-level locking desk claims, and background expiration cascade checks.
- `src/services/series-cancellation-service.ts`: Trigger desk cancellation listener / waitlist cascade when a desk booking or recurring desk series occurrence is cancelled.
- `src/services/booking-service.ts`: Integrate cancellation events when bookings are cancelled and ensure claim transitions verify desk availability.
- `src/components/calendar/BookingCard.tsx`: Render 'Join Waitlist' button and waitlist count tag when a desk is reserved on the selected date.
- `src/app/(dashboard)/bookings/page.tsx`: Integrate waitlist enqueue modal and trigger waitlist status feedback on booked desk cards.
- `src/app/(dashboard)/waitlist/page.tsx`: New Next.js App Router page in src/app/(dashboard)/ for employee personal waitlist dashboard displaying active queues, anonymized positions, countdown timers, claim actions, and leave modals.
- `src/app/(dashboard)/admin/waitlists/page.tsx`: New Next.js App Router page in src/app/(dashboard)/ for workplace administrators to view all waitlist queues across desks, remove entries with audit reasons, and adjust the hold duration slider.

## Conventions

- Dual API route mounting: all Express endpoints must be mounted under both /api/v1 and /api prefixes.
- Database access via Prisma ORM 5.19 with raw SQL fallback for PostgreSQL-specific transactional locking and exclusion constraints.
- Authentication via Bearer JWT verified with HMAC-SHA256 signature against JWT_SECRET environment variable; user payload attached to req.user.
- Role authorization: Workplace administrative actions check for workplace manager/admin privileges ('workplace_manager'); standard endpoints restrict access to session user_id.
- Date and time conventions: booking dates use calendar string format (YYYY-MM-DD) and daily operating times use strict 5-character string format (HH:mm).
- Concurrency control: use PostgreSQL advisory locks (pg_advisory_xact_lock) and row-level locks (SELECT FOR UPDATE) to prevent double claims and race conditions.
- Path alias @/* maps directly to ./src/* in TypeScript imports.

## Tables

- waitlist_entries: id (UUID PK), desk_id (UUID FK desks.id), user_id (VARCHAR(120)), booking_date (DATE), status (VARCHAR/enum: waiting, notified, claimed, expired, cancelled), hold_expires_at (TIMESTAMPTZ(6)), cancellation_reason (VARCHAR(255)), created_at (TIMESTAMPTZ(6)), updated_at (TIMESTAMPTZ(6
- waitlist_settings: id (UUID PK), hold_duration_minutes (INTEGER with CHECK 5-60), updated_by (VARCHAR(120)), updated_at (TIMESTAMPTZ(6))
- bookings: id (UUID PK), resource_id (UUID), resource_type (ResourceType), floor_id (UUID FK), booking_date (DATE), start_time (VARCHAR(5)), end_time (VARCHAR(5)), status (BookingStatus), user_id (VARCHAR(120)), series_id (UUID FK)
- desks: id (UUID PK), floor_id (UUID FK floors.id), code (VARCHAR(50)), is_active (BOOLEAN), created_at (TIMESTAMPTZ(6))
- booking_audit_logs: id (UUID PK), booking_id (UUID FK bookings.id), action (AuditAction), performed_by (VARCHAR(120)), performed_by_role (VARCHAR(60)), reason (VARCHAR(255)), created_at (TIMESTAMPTZ(6))

## Who else uses this

- src/routes/booking-router.ts reads and writes bookings and invokes series-cancellation-service on reservation cancellation.
- src/services/booking-service.ts enforces half-open interval conflict detection and transactional advisory locks on the bookings table.
- src/routes/floor-router.ts and src/services/floor-service.ts read floor layouts and desk availability.
- src/components/floor-plan/FloorCanvas.tsx and src/components/floor-plan/BookingModal.tsx manage interactive floor plan selection and desk reservations.

## Keep green

- __tests__/booking-api.test.ts: Conflict detection engine, advisory locking, and single booking cancellation.
- __tests__/recurring-booking.test.ts: Atomic series creation, conflict skipping, and recurrence date expansion.
- __tests__/recurring-cancellation.test.ts: Series cancellation, ownership verification, and audit log generation.
- __tests__/schema-and-concurrency.test.ts: PostgreSQL exclusion constraints and concurrent booking tests.
- __tests__/floor-api.test.ts: Floor layout and availability endpoints.
- __tests__/calendar-ui.test.ts: Calendar schedule grid and booking card UI rendering.
- npm run typecheck: TypeScript compiler checks across all server and client modules.
- npm run lint: ESLint validation rules.

## The fence

Approved at H2: DeskFlow is a brand new office seat and room booking application requiring its own project, repository, and database tables (waitlist_entries, waitlist_settings) because TLE currently has no office seat or room booking application.

## Not known

- Background worker execution infrastructure in production: whether BullMQ with Redis 7 or an in-process cron scheduler / AWS EventBridge rule is preferred for the 60-second expiration cascade worker.
- Email and in-app notification infrastructure: specific SMTP / AWS SES credentials and WebSocket/SSE gateway adapters are not yet configured in the DeskFlow codebase.
- User database table: users are currently authenticated via JWT claims without a dedicated Prisma users table in deskflow.
