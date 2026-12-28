# context.md for REQ-1003

From flightdeck-Repos/deskflow at e6bf697145.

## Edit

- `prisma/schema.prisma`: Define RecurringSeries model, add series_id foreign key relation on Booking, and declare composite indices for conflict queries.
- `prisma/migrations/`: Folder for new SQL migration defining recurring_series table, adding series_id foreign key to bookings with ON DELETE SET NULL, and creating composite indices.
- `src/services/booking-service.ts`: Implement pg_advisory_xact_lock transactional concurrency control, weekly recurrence rule expansion within 90 days, dry-run conflict validation, and occurrence/series cancellation logic.
- `src/routes/booking-router.ts`: Add POST /recurring/validate, POST /recurring, and DELETE /series/:series_id endpoints, and adapt POST / and DELETE /:id to support recurring bookings.
- `src/app.ts`: Mount booking routes at both /api/bookings and /api/v1/bookings to serve both new spec endpoints and existing router paths.
- `src/app/(dashboard)/bookings/page.tsx`: Update booking dashboard to display recurring series groupings, series-level cancellation buttons, and links to recurring booking flows.
- `src/app/(dashboard)/bookings/recurring/`: Folder for /bookings/recurring page implementing resource picker, weekly recurrence selectors, 90-day boundary validation, and Conflict Review Drawer.
- `src/app/(dashboard)/bookings/my-bookings/`: Folder for /bookings/my-bookings page displaying confirmed reservations and recurring series with individual and full-series cancellation modal controls.
- `src/components/calendar/`: Add ConflictReviewDrawer and recurrence scheduling picker UI components for recurring reservation workflows.
- `__tests__/booking-api.test.ts`: Add test suites for recurrence validation, atomic series creation, conflict skip behavior, series cancellation, and ownership authorization.
- `__tests__/schema-and-concurrency.test.ts`: Add tests for recurring_series DDL, foreign key constraints, composite conflict indexes, and pg_advisory_xact_lock concurrency serialization.

## Conventions

- Path alias @/* maps to ./src/* in tsconfig.json.
- Express routers use factory functions receiving injected service instances (e.g. createBookingRouter(bookingService)).
- Endpoints require authenticateToken middleware expecting Bearer JWT authorization headers with req.user context.
- Role-based authorization checks token ownership (user_id matches booking.user_id) with workplace_manager override.
- Date inputs require YYYY-MM-DD format and time inputs require strict 24-hour HH:mm zero-padded strings.
- Domain service errors (BookingValidationError, BookingConflictError, BookingForbiddenError, BookingNotFoundError) are mapped by routers to 400/422, 409, 403, and 404 HTTP statuses.
- Database mutations and locking run inside Prisma $transaction using parameterized SQL queries with zero string concatenation.
- Booking overlap queries use half-open interval checks (start_time < requested_end AND end_time > requested_start) for confirmed status records.
- Tailwind CSS dark palette (slate-950 background, slate-900 cards, slate-100 text) is used across Next.js App Router views.

## Tables

- bookings: id (UUID PK), series_id (UUID FK nullable to recurring_series.id), user_id (VARCHAR(120)), resource_type (desk/room), resource_id (UUID), floor_id (UUID), booking_date (DATE), start_time (VARCHAR(5)), end_time (VARCHAR(5)), status (confirmed/cancelled/completed), cancellation_reason (VARCH
- recurring_series: id (UUID PK), user_id (VARCHAR(120)), resource_id (UUID), resource_type (VARCHAR(10)), frequency (VARCHAR(20)), days_of_week (INT[]), start_date (DATE), end_date (DATE), start_time_of_day (TIME), end_time_of_day (TIME), status (VARCHAR(20)), created_at (TIMESTAMPTZ), updated_at (TI
- booking_audit_logs: id (UUID PK), booking_id (UUID FK), action (create/cancel/override), performed_by (VARCHAR(120)), performed_by_role (VARCHAR(60)), reason (VARCHAR(255)), created_at (TIMESTAMPTZ)
- desks: id (UUID PK), floor_id (UUID FK), code (VARCHAR(50)), is_active (BOOLEAN)
- meeting_rooms: id (UUID PK), floor_id (UUID FK), name (VARCHAR(120)), capacity (INT), is_active (BOOLEAN)
- floors: id (UUID PK), name (VARCHAR(120)), building_name (VARCHAR(120)), floor_number (INT), is_active (BOOLEAN)

## Who else uses this

- src/services/floor-service.ts and src/routes/floor-router.ts read bookings table to compute real-time space availability for desks and rooms on floor layouts.
- src/components/floor-plan/BookingModal.tsx and src/app/(dashboard)/floor-plan/page.tsx query space availability and trigger single booking reservations from the floor plan canvas.
- src/components/calendar/ScheduleGrid.tsx and DatePickerBar.tsx read space reservations to render hourly availability matrices from 08:00 to 20:00.
- Upcoming REQ-1004 (waitlist notifications) and REQ-1006 (occupancy analytics) depend on bookings status transitions and cancellation events.
- Upcoming REQ-1005 (admin panel) configures floors, desks, rooms, and permissions associated with booked resources.

## Keep green

- __tests__/booking-api.test.ts: Concurrent booking creation returning 201 and 409, 403 on non-owner cancellation, audit log write on workplace manager override, 08:00-20:00 operating hours validation, 30m-8h duration limits, and /api/v1/bookings/my response structure.
- __tests__/calendar-ui.test.ts: ScheduleGrid hourly slots rendering (08:00 to 20:00), cancellation button flow and modal prompt, card removal upon cancellation, and race condition prevention during rapid date switches.
- __tests__/floor-api.test.ts: GET /api/v1/floors/:id/availability returning masked booker details without exposing PII (no email, phone, user_id, or employee_id), 401 on unauthenticated access, and floor layout vector dimensions.
- __tests__/schema-and-concurrency.test.ts: Initial Prisma migration verification, table structures, foreign key cascade behaviors, and PostgreSQL exclusion constraint blocking overlapping confirmed reservations.
- __tests__/floor-plan-ui.test.ts: Floor plan rendering, desk and room nodes, and interactive bottom sheet / modal behaviors.

## The fence

Approved at H2: DeskFlow is an entirely new application at TLE with no pre-existing reservation tables or repositories; supporting reservation series, slot conflict detection, and individual occurrences requires a new project repository and schema tables.

## Not known

- look_up_table returned 'Nothing found' because the live PostgreSQL database instance is offline during static analysis.
- Production JWT secret and token signing mechanism outside the local test token fixture in src/lib/auth/rbac.ts.
- Whether the existing PostgreSQL exclusion constraint in migration SQL will be supplemented or replaced by pg_advisory_xact_lock for recurring multi-date batch inserts.
