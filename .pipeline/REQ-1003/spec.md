# Tech spec: Prevent double bookings and support recurring bookings

**REQ-1003** · version 2 · for the BRD version 2 · written by the Specs & Architect agent · a draft until the tech lead approves it

## 1. Approach

DeskFlow is built as a brand new standalone web application with a modern, responsive user experience tailored specifically for office desk and meeting room reservations, directly addressing feedback to implement a fresh, new design rather than inheriting legacy portal templates. Concurrency control and conflict prevention are implemented using PostgreSQL transaction-level advisory locks paired with half-open interval checks (start_time < existing_end_time AND end_time > existing_start_time for confirmed bookings). The recurring booking engine expands weekly recurrence rules (such as every Monday and Friday) up to a strict 90-day window, executes dry-run conflict detection across all target dates, and allows employees to review and resolve conflicting slots before atomic batch creation. Individual occurrence rows are materialized in the bookings table with a recurring series foreign key, enabling independent occurrence cancellation as well as complete series cancellation. TLE's centralized JWT authentication infrastructure is reused for identity and role verification.

## 2. Architecture

### DeskFlow Application Architecture

- **Parts**: Web Frontend (Next.js React SPA with brand new UI component design), Core API Service (Node.js/Express REST API), Database (PostgreSQL 15).
- **Stack**: Next.js, React, Tailwind CSS, TypeScript, Node.js, Express, PostgreSQL, pg driver.
- **Folders**:
- `apps/web/src/pages/bookings`: Booking pages including recurring scheduling and reservation management.
- `apps/web/src/components/bookings`: Recurrence picker, conflict review drawer, reservation cards.
- `apps/web/src/components/ui`: Brand new design system components (buttons, dialogs, drawers, badges).
- `apps/api/src/routes/bookings`: Express booking and recurring series route handlers.
- `apps/api/src/services/conflict`: Conflict detection and advisory lock management.
- `apps/api/src/services/recurrence`: Weekly rule expansion and batch occurrence generator.
- `apps/api/src/db/migrations`: DDL migrations for bookings and recurring_series tables.
- **Environments**: Development (local Docker PostgreSQL), Staging (AWS ECS + RDS PostgreSQL single AZ), Production (AWS ECS + RDS PostgreSQL Multi-AZ with read replicas).

## 3. ui/

| Screen | Change | States |
|---|---|---|
| /bookings/recurring | Brand new application design for recurring schedule creation. Provides a modern reservation wizard where employees select resource type (desk or room), specific resource, time window (in 15-minute intervals), repeating days of the week (e.g. Monday, Friday), and date range up to 90 days. Includes a live Conflict Review Drawer that visualizes conflicting dates side-by-side with confirmed dates, offering options to skip conflicted dates or pick alternative slots before submitting. | empty: prompt card guiding user to choose a desk or room and select repeating days; error: banner with field validation messages or detailed conflict summary breakdown per date; loading: animated skeleton card indicating conflict validation is evaluating occurrences; phone: single-column responsive view with vertical day selectors and sticky bottom action bar |
| /bookings/my-bookings | Brand new application design for reservation and recurring schedule management. Employees can view all active and upcoming desk and room bookings grouped by date or recurring series. Provides granular action controls allowing users to cancel an individual occurrence or cancel the entire recurring series with real-time slot release confirmation dialogs. | empty: illustration with message indicating no active reservations and a button to book a desk or room; error: alert toast indicating cancellation failure or network timeout; loading: skeleton cards showing booking placeholders; phone: mobile card stack with swipeable actions and bottom drawer confirmation modal |

## 4. api/

### `POST /api/bookings`

Creates a single reservation for a desk or meeting room after checking for overlapping bookings using transaction advisory locks.

- **Who:** Authenticated employees and workplace administrators; verified via server-side Bearer JWT token in Authorization header.
- **Input:** JSON object with resource_id (UUID), resource_type ('desk' | 'room'), start_time (ISO-8601 UTC timestamp), end_time (ISO-8601 UTC timestamp strictly after start_time), idempotency_key (UUID string).
- **Output:** HTTP 201 Created with JSON body { id: UUID, resource_id: UUID, resource_type: string, user_id: string, start_time: string, end_time: string, status: 'confirmed', created_at: string }.
- **Errors:** HTTP 400 Bad Request if duration <= 0 or invalid format; HTTP 401 Unauthorized if unauthenticated; HTTP 409 Conflict if an active booking overlaps with requested slot; HTTP 422 Unprocessable Entity if schema validation fails.

### `POST /api/bookings/recurring/validate`

Evaluates recurring booking parameters and returns all generated occurrences alongside conflict status for each date without persisting records.

- **Who:** Authenticated employees and workplace administrators; verified via server-side Bearer JWT token.
- **Input:** JSON object with resource_id (UUID), resource_type ('desk' | 'room'), start_time_of_day ('HH:mm'), end_time_of_day ('HH:mm'), days_of_week (array of integers 1-7 where 1=Monday), start_date (YYYY-MM-DD), end_date (YYYY-MM-DD within 90 days of start_date).
- **Output:** HTTP 200 OK with JSON body { total_occurrences: number, conflicts_count: number, occurrences: [{ date: string, start_time: string, end_time: string, has_conflict: boolean, conflicting_booking_id: string | null }] }.
- **Errors:** HTTP 400 Bad Request if end_date > start_date + 90 days or empty days_of_week; HTTP 401 Unauthorized; HTTP 422 Unprocessable Entity on schema validation failure.

### `POST /api/bookings/recurring`

Creates a recurring reservation series and commits confirmed occurrence records atomically, optionally omitting conflicted dates when skip_conflicts is true.

- **Who:** Authenticated employees and workplace administrators; verified via server-side Bearer JWT token.
- **Input:** JSON object with resource_id (UUID), resource_type ('desk' | 'room'), start_time_of_day ('HH:mm'), end_time_of_day ('HH:mm'), days_of_week (array of integers 1-7), start_date (YYYY-MM-DD), end_date (YYYY-MM-DD <= 90 days), skip_conflicts (boolean, default false), idempotency_key (UUID).
- **Output:** HTTP 201 Created with JSON body { series_id: UUID, created_count: number, skipped_count: number, bookings: [{ id: UUID, date: string, start_time: string, end_time: string, status: 'confirmed' }] }.
- **Errors:** HTTP 400 Bad Request if invalid schedule or horizon > 90 days; HTTP 401 Unauthorized; HTTP 409 Conflict if conflicts exist and skip_conflicts is false; HTTP 422 Unprocessable Entity on validation failure.

### `GET /api/bookings/my-bookings`

Retrieves the authenticated user's confirmed reservations and recurring booking series.

- **Who:** Authenticated employees viewing their own reservations; verified via session token user_id.
- **Input:** Optional query parameters: status ('confirmed' | 'cancelled'), limit (integer, default 50, max 100), offset (integer, default 0).
- **Output:** HTTP 200 OK with JSON body { total: number, bookings: [{ id: UUID, series_id: UUID | null, resource_id: UUID, resource_type: string, start_time: string, end_time: string, status: string, created_at: string }] }.
- **Errors:** HTTP 401 Unauthorized if unauthenticated; HTTP 422 Unprocessable Entity on invalid query params.

### `DELETE /api/bookings/:id`

Cancels a single booking occurrence and immediately frees the resource time slot for subsequent bookings.

- **Who:** Booking owner or workplace administrator; verified by checking token user_id and roles against the booking record.
- **Input:** Path parameter id (UUID).
- **Output:** HTTP 200 OK with JSON body { id: UUID, status: 'cancelled', cancelled_at: string }.
- **Errors:** HTTP 401 Unauthorized; HTTP 403 Forbidden if user is not the booking owner and not a workplace admin; HTTP 404 Not Found if booking id does not exist; HTTP 409 Conflict if already cancelled.

### `DELETE /api/bookings/series/:series_id`

Cancels an entire recurring booking series and marks all future occurrences as cancelled, releasing slots immediately.

- **Who:** Series owner or workplace administrator; verified by checking token user_id and roles against recurring_series record.
- **Input:** Path parameter series_id (UUID).
- **Output:** HTTP 200 OK with JSON body { series_id: UUID, cancelled_occurrences_count: number, status: 'cancelled' }.
- **Errors:** HTTP 401 Unauthorized; HTTP 403 Forbidden if user is not the series owner and not a workplace admin; HTTP 404 Not Found if series_id does not exist.

## 5. Data

| Table | Use | Change | Undo |
|---|---|---|---|
| bookings | Read and written for reservation creation, overlap conflict detection, occurrence tracking, and single cancellations. Columns: id (UUID PK), series_id (UUID FK nullable), resource_id (UUID NOT NULL), resource_type (VARCHAR(10) NOT NULL), user_id (VARCHAR(64) NOT NULL), start_time (TIMESTAMPTZ NOT NULL), end_time (TIMESTAMPTZ NOT NULL), status (VARCHAR(20) NOT NULL DEFAULT 'confirmed'), created_at (TIMESTAMPTZ NOT NULL DEFAULT NOW()), updated_at (TIMESTAMPTZ NOT NULL DEFAULT NOW()). | New table | DROP TABLE IF EXISTS bookings CASCADE; |
| recurring_series | Read and written for storing recurrence rules and managing recurring series lifecycles. Columns: id (UUID PK), user_id (VARCHAR(64) NOT NULL), resource_id (UUID NOT NULL), resource_type (VARCHAR(10) NOT NULL), frequency (VARCHAR(20) NOT NULL DEFAULT 'weekly'), days_of_week (INT[] NOT NULL), start_date (DATE NOT NULL), end_date (DATE NOT NULL), start_time_of_day (TIME NOT NULL), end_time_of_day (TIME NOT NULL), status (VARCHAR(20) NOT NULL DEFAULT 'confirmed'), created_at (TIMESTAMPTZ NOT NULL DE | New table | DROP TABLE IF EXISTS recurring_series CASCADE; |

## 6. Decisions

| Decision | Choice | Why |
|---|---|---|
| User interface design approach for DeskFlow | Build a brand new application design with fresh UI components and layout rather than adapting existing legacy portal themes. | DeskFlow is an entirely new product at TLE. A modern, intuitive design tailored to floor maps, recurring schedule pickers, and conflict resolution provides an optimal user experience as requested by product feedback. |
| Concurrency control mechanism for double-booking prevention | Transaction-scoped PostgreSQL advisory locks using pg_advisory_xact_lock(hashtext(resource_id::text // date_trunc('day', start_time)::text)) combined with half-open overlap check query. | Advisory locks serialize concurrent booking attempts for the same resource on the same date without locking the entire table or causing row lock deadlocks, guaranteeing zero double bookings under heavy concurrent traffic. |
| Representation of recurring booking instances | Materialize discrete occurrence rows in the bookings table linked by series_id at reservation creation time rather than computing occurrences dynamically. | Materialized occurrences allow fast indexed B-tree queries for real-time overlap detection, simple per-date status tracking, independent single-date cancellation, and seamless integration with floor plan availability views. |
| Overlap interval boundary condition | Half-open time interval logic: requested start_time < existing end_time AND requested end_time > existing start_time where status = 'confirmed'. | Ensures back-to-back bookings touching at the exact minute boundary (such as 09:00-10:00 and 10:00-11:00) succeed cleanly without conflict, while any overlapping minute is blocked. |

## 7. Security

- Bearer JWT token authentication verified on every booking and recurring series API endpoint.
- Server-side authorization ensures employees can only modify or cancel reservations where user_id matches token identity; workplace admin role bypasses ownership check for administrative cancellation.
- Database queries use parameterized statements exclusively to eliminate SQL injection vulnerabilities.
- Strict schema validation rejects unexpected fields and enforces hard limits including 90-day recurrence horizon.
- Audit log records emitted for every booking creation, modification, and cancellation capturing timestamp, user_id, resource_id, and action.

## 8. TLE’s standards

| Standard | How it is met |
|---|---|
| SEC-a | No secrets or private keys are stored on the client. Authentication tokens are issued via server-side endpoints and transmitted via standard Bearer headers over HTTPS. |
| SEC-b | Every booking cancellation and modification endpoint queries the database record and verifies that record.user_id matches the authenticated token user_id, permitting only authorized owners or workplace administrators to perform updates. |
| SEC-c | OWASP API Top 10 controls are enforced: strict input validation on all payloads, rate limiting to mitigate denial of service, parameterized queries to prevent SQL injection, and granular object-level authorization checks. |
| DB-a | All queries for conflict checks, bookings, and series mutations utilize parameterized SQL statements ($1, $2, ...) with zero string interpolation. |
| DB-b | The PostgreSQL database runs in a private VPC subnet with no public internet route, accessible only to backend DeskFlow API instances within the same security group. |
| DB-c | Database design conforms to Third Normal Form (3NF): recurring series parameters reside in recurring_series, and individual instances reside in bookings linked by the series_id foreign key. |
| DB-d | Foreign key constraint fk_bookings_series references recurring_series(id) with ON DELETE SET NULL to maintain booking integrity while avoiding cascading deletions. |
| DB-e | Composite B-tree index idx_bookings_resource_status_time ON bookings (resource_id, status, start_time, end_time) directly accelerates conflict detection overlap queries. Index idx_bookings_user ON bookings (user_id, start_time) serves GET /api/bookings/my-bookings. |
| DB-f | DeskFlow connects using a dedicated application database user (deskflow_app) restricted to SELECT, INSERT, UPDATE on application tables, with no DDL or superuser privileges. |
| VAL-a | Four validation layers are implemented: client-side form controls, API edge schema parsing (Zod), business logic recurrence validation (<= 90 days, non-empty weekdays), and database CHECK constraints (end_time > start_time). |
| VAL-b | API edge schema validation rejects unknown or unexpected JSON fields with HTTP 422 Unprocessable Entity. |
| VAL-c | Hard limits are enforced: maximum 90 days recurrence range, maximum 30 occurrences per recurring series request, and minimum 15-minute booking interval. |

24 of the 62 standards were not checked: their wording is not in FlightDeck.

## 9. Stories

### S1: Create database schema, constraints, and composite indices

Define and apply database migrations creating bookings and recurring_series tables with status constraints, foreign keys, and composite indices for conflict queries.

- **Covers:** R1, R2, R3, R4, R5
- **Waits for:** nothing
- **Size:** small

- Given migration scripts are executed, When querying the database schema, Then bookings and recurring_series tables exist with all specified columns, foreign keys, CHECK constraints, and composite indices.

### S2: Implement conflict detection engine and single booking API

Implement transactional conflict validation engine with pg_advisory_xact_lock and build POST /api/bookings route preventing overlapping desk and room reservations.

- **Covers:** R1, R2
- **Waits for:** S1
- **Size:** medium

- Given Desk A is reserved from 09:00 to 12:00 on 2025-06-02, When another user submits a reservation request for Desk A from 10:00 to 11:00 on 2025-06-02, Then the system rejects the booking with an HTTP 409 Conflict error indicating the overlapping time slot.
- Given Desk A is reserved from 09:00 to 12:00 on 2025-06-02, When a user submits a booking request for Desk A from 12:00 to 14:00 on 2025-06-02, Then the booking is accepted and confirmed without conflict.
- Given Meeting Room 1 is booked from 14:00 to 15:30 on 2025-06-02, When an employee attempts to book Meeting Room 1 from 15:00 to 16:00 on 2025-06-02, Then the system blocks the reservation and returns an HTTP 409 Conflict error specifying the conflicting meeting slot.

### S3: Build recurrence rule expansion and dry-run validation API

Develop recurrence expansion service calculating weekly occurrence dates up to 90 days and build POST /api/bookings/recurring/validate to report conflicts prior to saving.

- **Covers:** R3, R4
- **Waits for:** S1
- **Size:** medium

- Given an employee selects Desk B from 09:00 to 17:00, When the employee sets recurrence to every Monday and Friday from 2025-06-02 to 2025-06-30, Then the system generates 9 reservation occurrences matching each Monday and Friday within that date range.
- Given an employee requests a recurring booking for every Friday across 4 weeks on Desk C, When Friday of week 2 is already booked by another user, Then the system highlights the conflict on week 2 and allows the employee to skip the conflicted date or select an alternate desk.

### S4: Build recurring series creation and cancellation endpoints

Implement POST /api/bookings/recurring for atomic recurring series creation, DELETE /api/bookings/:id for single cancellation, and DELETE /api/bookings/series/:series_id for series cancellation with ownership checks.

- **Covers:** R3, R4, R5
- **Waits for:** S2, S3
- **Size:** medium

- Given an employee submits a recurring booking request with 0 conflicts across all requested dates, When the booking is processed, Then all occurrences in the series are confirmed atomically.
- Given an employee has a confirmed booking for Desk A from 09:00 to 12:00 on 2025-06-02, When the employee submits a cancellation request for that booking, Then the booking status updates to 'cancelled' and the time slot 09:00 to 12:00 becomes immediately available for other users to reserve.
- Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences, When the employee cancels the entire recurring series, Then all 8 future occurrences are marked as 'cancelled' and all corresponding slots are freed for new bookings.
- Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences, When the employee cancels only the occurrence on 2025-06-09, Then only that single date is marked 'cancelled' while the remaining 7 occurrences stay confirmed.
- Given an employee attempts to cancel another user's reservation without administrator privileges, When the cancellation request is evaluated, Then the system rejects the request with an HTTP 403 Forbidden error.

### S5: Build recurring reservation screen with conflict review drawer

Build /bookings/recurring page using DeskFlow's brand new application design, featuring resource selection, weekly recurrence pickers, 90-day boundary validation, and interactive Conflict Review Drawer.

- **Covers:** R1, R2, R3, R4
- **Waits for:** S3
- **Size:** medium

- Given an employee navigates to the recurring booking screen, When selecting recurrence days and dates, Then the system displays a live conflict review drawer flagging overlapping slots with options to skip conflicted dates before confirming.
- Given an employee selects a 95-day booking window, When validating the form, Then the UI blocks submission and displays a validation error enforcing the 90-day maximum horizon.

### S6: Build reservation management screen for occurrence and series cancellations

Build /bookings/my-bookings page using DeskFlow's brand new application design to list confirmed reservations and recurring series with one-click individual and full-series cancellation actions.

- **Covers:** R5
- **Waits for:** S4
- **Size:** small

- Given an employee has confirmed reservations, When viewing the reservations management screen, Then each booking displays single-occurrence and series cancellation action buttons.
- Given an employee clicks cancel on a recurring series, When confirming the action modal, Then the UI sends the cancellation request and updates the series occurrences to cancelled in real time.

## 10. Unit tests to write first

**S1**

- test_schema_migration_creates_bookings_and_recurring_series_tables_with_indexes

**S2**

- test_detect_conflict_returns_true_for_overlapping_intervals_and_false_for_adjacent_intervals

**S3**

- test_expand_weekly_recurrence_generates_correct_dates_and_enforces_90_day_limit

**S4**

- test_cancel_booking_sets_status_cancelled_and_enforces_authorization

**S5**

- test_recurring_booking_form_validates_90_day_max_and_displays_conflict_drawer

**S6**

- test_reservation_list_renders_cancel_actions_and_triggers_cancellation_modal

## 11. Risks

- DeskFlow is a new application; database tables bookings and recurring_series and API routes are brand new and require DDL migration execution before service deployment.
- PostgreSQL advisory locks hash resource_id and date into a 64-bit integer; rare hash collisions could serialize unrelated resources on the exact same date, safely mitigating concurrency at minimal throughput cost.
- Server time synchronization across container nodes must be enforced via NTP to prevent subtle timestamp discrepancies during UTC interval comparison.
