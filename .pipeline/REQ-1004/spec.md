# Tech spec: Notify waitlisted users when a booked desk becomes free

**REQ-1004** · version 2 · for the BRD version 2 · written by the Specs & Architect agent · a draft until the tech lead approves it

## 1. Approach

DeskFlow is a brand new office seat and room booking application with a fresh, greenfield architectural design; no code, schemas, or UI components are reused from existing TLE legacy systems because TLE has no prior office seat or room booking software. The waitlist system is designed as a native event-driven FIFO queue service built directly into the new DeskFlow project. It listens to desk cancellation domain events emitted by DeskFlow's reservation engine. Upon cancellation, the service transitions the desk to a temporary 'held' state and emits an availability notification (email and in-app) to the first queued employee within 60 seconds. A lightweight cron background worker checks for expired hold windows every 60 seconds, cascading the claim offer sequentially down the FIFO queue. All components, schemas, authentication guards, and UI views are built anew specifically for DeskFlow.

## 2. Architecture

### Parts
- **DeskFlow Web Client**: React / TypeScript single-page application rendering booking cards, employee waitlist screen, and admin queue panel.
- **DeskFlow API Service**: Node.js / Express backend handling waitlist business logic, authentication, and REST APIs.
- **Cascading Expiry Worker**: Background cron process (every 60s) checking unexercised hold expirations and cascading notifications.
- **Notification Adapter**: Internal mail and in-app event dispatcher delivering claim alerts within 60 seconds.
- **PostgreSQL Database**: Primary relational datastore storing waitlist entries, configuration settings, desks, and reservations.

### Stack
- Frontend: React 18, TypeScript, Tailwind CSS
- Backend: Node.js 20, TypeScript, Express, Prisma ORM
- Database: PostgreSQL 16
- Background Jobs: Node.js scheduler / BullMQ with Redis 7
- Notifications: SMTP / SES for emails, WebSocket / SSE for real-time in-app alerts

### Folders
- `src/modules/waitlist/`
- `waitlist.controller.ts`: HTTP request handlers and route definitions
- `waitlist.service.ts`: FIFO queue business logic, join/leave/claim workflows
- `waitlist.repository.ts`: Database query layer and row-level locking transactions
- `waitlist.listener.ts`: Desk cancellation event consumer
- `waitlist.worker.ts`: Expiration cascade scheduled worker
- `dto/`: Input validation DTO schemas
- `src/database/migrations/`: SQL migration files for waitlist tables and indexes
- `client/src/features/waitlist/`
- `components/`: WaitlistButton, ActiveWaitlistCard, AdminWaitlistTable
- `hooks/`: useWaitlist, useClaimDesk
- `pages/`: WaitlistPage.tsx, AdminWaitlistPage.tsx

### Environments
- **Dev**: Local Docker Compose running PostgreSQL 16 and Redis 7; mock mailer.
- **UAT / Staging**: Dedicated Kubernetes namespace with isolated staging database and mock email sink for tester verification.
- **Production**: High-availability multi-AZ RDS PostgreSQL cluster, horizontal auto-scaling backend pods, managed SMTP delivery.

## 3. ui/

| Screen | Change | States |
|---|---|---|
| deskflow /bookings | On desk selection card, display 'Join Waitlist' button when desk is reserved for the selected date; hide direct booking CTA. Display active waitlist count tag (e.g. '3 on waitlist') without showing user identities. | empty (no desks or bookings found on date), error (network failure alert), loading (skeleton cards for desk grid), phone (stacked cards with full-width waitlist button) |
| deskflow /waitlist | Employee dashboard displaying active waitlists with desk identifier, date, anonymized queue position, status ('waiting', 'notified'), claim countdown timer if notified, 'Claim Desk' action button, and 'Leave Waitlist' confirmation modal. | empty (message stating 'You have no active desk waitlists' with link to /bookings), error (toast error on leave or claim action failure), loading (skeleton cards for queued items), phone (responsive list cards with sticky claim action banner) |
| deskflow /admin/waitlists | Workplace Administrator console displaying all desk waitlist queues filterable by desk, date, and status. Shows employee names, emails, joined timestamp, current position, status, and 'Remove' action per entry. Top panel includes hold window duration slider/input (5-60 min) with 'Save Configuration' button. | empty (table empty state 'No waitlists found for selected filters'), error (inline banner on configuration update or entry cancellation failure), loading (table rows skeleton), phone (horizontal scrollable table with compact action dropdown) |

## 4. api/

### `POST /api/v1/waitlists`

Enqueues an authenticated employee to the FIFO waitlist for a specific desk and date.

- **Who:** Authenticated employees; verified via session JWT bearer token
- **Input:** JSON body: { "desk_id": "UUID", "booking_date": "YYYY-MM-DD" }
- **Output:** JSON body: { "id": "UUID", "desk_id": "UUID", "booking_date": "YYYY-MM-DD", "queue_position": 2, "status": "waiting", "created_at": "ISO-8601" }
- **Errors:** 400 Bad Request (invalid date, user holds active booking for desk), 401 Unauthorized, 404 Not Found (desk does not exist), 409 Conflict (user already waitlisted for this desk/date)

### `GET /api/v1/waitlists/me`

Retrieves active and historical waitlist entries belonging exclusively to the authenticated employee.

- **Who:** Authenticated employees; scoped strictly to session user_id
- **Input:** Query params: ?status=waiting,notified&limit=20&offset=0
- **Output:** JSON body: { "items": [{ "id": "UUID", "desk_id": "UUID", "desk_name": "string", "booking_date": "YYYY-MM-DD", "queue_position": 1, "status": "notified", "hold_expires_at": "ISO-8601", "created_at": "ISO-8601" }], "total": 1 }
- **Errors:** 401 Unauthorized

### `DELETE /api/v1/waitlists/:id`

Cancels a waitlist entry. Employees can cancel their own; Workplace Admins can cancel any entry with an audit log.

- **Who:** Authenticated entry owner or user with role 'workplace_admin'; checked by authorization middleware
- **Input:** URL param: id (UUID). Optional JSON body for admin: { "reason": "string" }
- **Output:** JSON body: { "id": "UUID", "status": "cancelled", "cancelled_at": "ISO-8601" }
- **Errors:** 401 Unauthorized, 403 Forbidden (employee attempting to cancel another user's entry), 404 Not Found

### `POST /api/v1/waitlists/:id/claim`

Claims a freed desk during an active hold window and creates a confirmed desk booking.

- **Who:** Authenticated employee whose waitlist entry status is 'notified' and hold_expires_at is in the future; verified by session user_id
- **Input:** URL param: id (UUID)
- **Output:** JSON body: { "booking_id": "UUID", "desk_id": "UUID", "booking_date": "YYYY-MM-DD", "status": "confirmed" }
- **Errors:** 401 Unauthorized, 403 Forbidden (not entry owner), 404 Not Found, 410 Gone (hold expired or desk already claimed)

### `GET /api/v1/admin/waitlists`

Lists all waitlist queues across desks and dates with full employee identity details for administrators.

- **Who:** Users with role 'workplace_admin'; validated via role claims in auth session
- **Input:** Query params: ?desk_id=UUID&booking_date=YYYY-MM-DD&status=all&limit=50&offset=0
- **Output:** JSON body: { "items": [{ "id": "UUID", "desk_id": "UUID", "desk_name": "string", "user_id": "UUID", "user_name": "string", "user_email": "string", "booking_date": "YYYY-MM-DD", "queue_position": 1, "status": "waiting", "created_at": "ISO-8601" }], "total": 1 }
- **Errors:** 401 Unauthorized, 403 Forbidden

### `PUT /api/v1/admin/waitlist-settings`

Updates the system-wide waitlist hold duration window.

- **Who:** Users with role 'workplace_admin'; validated via role claims in auth session
- **Input:** JSON body: { "hold_duration_minutes": 30 }
- **Output:** JSON body: { "hold_duration_minutes": 30, "updated_at": "ISO-8601", "updated_by": "UUID" }
- **Errors:** 400 Bad Request (hold_duration_minutes not between 5 and 60), 401 Unauthorized, 403 Forbidden

## 5. Data

| Table | Use | Change | Undo |
|---|---|---|---|
| waitlist_entries | Stores individual employee waitlist requests, FIFO timestamps, queue status, and claim expiration timestamps. Read on queue calculation, user dashboard, admin oversight, and expiry workers. Written on join, cancellation, notification cascade, and desk claiming. | New table | DROP TABLE IF EXISTS waitlist_entries CASCADE; |
| waitlist_settings | Stores administrative configuration for hold duration window. Read by notification cascade engine when calculating hold_expires_at. Written by Workplace Admins. | New table | DROP TABLE IF EXISTS waitlist_settings CASCADE; |

## 6. Decisions

| Decision | Choice | Why |
|---|---|---|
| Queue position calculation strategy | Dynamic window calculation ordered strictly by created_at ascending rather than static mutable integer columns. | Eliminates cascading database update locks across all waiting records whenever an intermediate user leaves the queue or expires. |
| Hold expiration and cascade execution mechanism | Hybrid approach: instant cascade trigger upon explicit booking cancellation combined with a 60-second periodic background worker for expired holds. | Guarantees notifications fire within 60 seconds of both immediate cancellations and passive window expirations without requiring complex distributed timer queues. |
| Concurrency lock for desk claim action | PostgreSQL SELECT FOR UPDATE row locking on waitlist_entries and target desk status during the claim transaction. | Prevents race conditions where a hold expires at the exact second a user clicks claim, guaranteeing no double reservations. |

## 7. Security

- Strict server-side Role-Based Access Control (RBAC): standard employees are prevented from accessing /admin/waitlists or modifying hold settings (SEC-b).
- Object-level authorization: employees can only view and cancel their own waitlist records; user_id is enforced from the authenticated session context, not from request parameters (SEC-b).
- Data privacy and masking: standard employee endpoints mask other employees' names, emails, and identifiers, providing only anonymized queue ordinal numbers (SEC-b).
- Input validation and strict schema enforcement: all payload inputs are validated using schema validators rejecting undeclared properties, SQL injection payloads, and invalid duration bounds (VAL-a, VAL-b, DB-a).
- Authentication tokens and credentials are encrypted in transit via TLS 1.3 and stored in HttpOnly secure cookies without leaking secrets to client-side storage (SEC-a).
- OWASP API Top 10 mitigation: protection against broken object-level authorization (BOLA), parameter tampering rejection, rate limiting (100 req/min/user), and audit logging of all admin actions (SEC-c).

## 8. TLE’s standards

| Standard | How it is met |
|---|---|
| SEC-a | No API keys, secret credentials, or administrative bypass tokens are passed to or stored within browser clients; authentication utilizes HttpOnly session cookies. |
| SEC-b | Every API endpoint executes server-side record ownership checks (user_id === session.user_id) and role authorization checks ('workplace_admin') on every query. |
| SEC-c | Follows OWASP API Top 10 defenses including broken object level authorization checks (BOLA), parameter tampering rejection, rate limiting (100 req/min/user), and audit logging of admin actions. |
| DB-a | All database queries use parameterized prepared statements through the ORM/query builder, preventing SQL injection. |
| DB-b | Database runs inside an isolated private virtual network without public IP assignment; application connects via encrypted private VPC endpoints. |
| DB-c | waitlist_entries and waitlist_settings adhere to Third Normal Form (3NF), isolating system settings from transactional entry records and avoiding transitive data dependencies. |
| DB-d | Foreign keys are strictly enforced on desk_id referencing desks(id) and user_id referencing users(id) with ON DELETE CASCADE or ON DELETE RESTRICT. |
| DB-e | Indexes created: idx_waitlist_desk_date_status (desk_id, booking_date, status, created_at) serving FIFO queue sorting and cascade queries; idx_waitlist_user_status (user_id, status) serving employee dashboard queries; idx_waitlist_expiry (status, hold_expires_at) serving the expiration worker. |
| DB-f | The application service connects using a low-privilege PostgreSQL user restricted to SELECT, INSERT, UPDATE, DELETE on DeskFlow tables without DDL or superuser privileges. |
| VAL-a | Implements 4 validation layers: client-side form validation, API gateway parameter checks, service-layer business rules (no self-booking), and database constraint enforcement. |
| VAL-b | JSON schemas reject unknown fields with strict error responses on all POST and PUT endpoints. |
| VAL-c | Hard pagination limits (maximum 50 entries per page on admin listings, maximum 20 entries on personal dashboard) and queue limit of 500 waitlist entries per desk/date. |

24 of the 62 standards were not checked: their wording is not in FlightDeck.

## 9. Stories

### S1: Create waitlist database schema, indexes, and settings repository

Create PostgreSQL migrations for waitlist_entries and waitlist_settings tables including foreign keys, check constraints (hold_duration between 5 and 60 minutes), and composite indexes for FIFO querying and expiration checks.

- **Covers:** R1, R4, R7
- **Waits for:** nothing
- **Size:** small

- Given the database migration runs, When inspecting the schema, Then waitlist_entries and waitlist_settings exist with required constraints and indexes.
- Given a waitlist_settings row, When hold_duration_minutes is set to 4 or 61, Then database check constraint rejects the insert.

### S2: Implement waitlist enqueue and personal management endpoints

Implement POST /api/v1/waitlists, GET /api/v1/waitlists/me, and DELETE /api/v1/waitlists/:id with duplicate entry checks, self-booking rejection, anonymized queue position calculation, and ownership verification.

- **Covers:** R2, R3, R5
- **Waits for:** S1
- **Size:** medium

- Given a booked desk, When an authenticated user calls POST /api/v1/waitlists, Then an entry is created with status 'waiting' and accurate FIFO position.
- Given a user already on the waitlist for D1 on 2025-04-01, When calling POST /api/v1/waitlists again, Then HTTP 409 Conflict is returned.
- Given a user holding a confirmed reservation for D1 on 2025-04-01, When calling POST /api/v1/waitlists, Then HTTP 400 Bad Request is returned.
- Given an authenticated user viewing /api/v1/waitlists/me, When the response returns, Then only the user's entries and anonymized queue position are returned.
- Given an authenticated user, When calling DELETE /api/v1/waitlists/:id for their entry, Then the status is set to 'cancelled'.

### S3: Implement desk cancellation listener, hold window cascade, and claim API

Create desk cancellation domain event listener that transitions freed desk to 'held', sets hold_expires_at, and dispatches notification to top waiting user within 60s. Build the 60-second expiration cascade worker and POST /api/v1/waitlists/:id/claim with row-level locking.

- **Covers:** R1, R4
- **Waits for:** S1, S2
- **Size:** medium

- Given desk D1 is cancelled with queued users, When cancellation event fires, Then top waitlisted user transitions to 'notified' with hold_expires_at set and notification dispatched within 60s.
- Given a notified user within the hold window, When calling POST /api/v1/waitlists/:id/claim, Then desk is booked and entry status transitions to 'claimed'.
- Given a notified user whose hold window has elapsed, When background worker runs, Then entry transitions to 'expired' and next queued user transitions to 'notified'.

### S4: Build workplace administrator waitlist oversight and configuration APIs

Build GET /api/v1/admin/waitlists and PUT /api/v1/admin/waitlist-settings with role guards ('workplace_admin'), full user visibility, admin entry cancellation, and duration bounds validation.

- **Covers:** R6, R7
- **Waits for:** S1
- **Size:** small

- Given an authenticated Workplace Admin, When requesting GET /api/v1/admin/waitlists, Then all queues with user identities and timestamps are returned.
- Given a standard employee, When requesting GET /api/v1/admin/waitlists or PUT /api/v1/admin/waitlist-settings, Then HTTP 403 Forbidden is returned.
- Given a Workplace Admin, When updating hold_duration_minutes to 30, Then the configuration updates and subsequent hold windows use 30 minutes.

### S5: Build responsive employee booking waitlist and personal queue views

Implement 'Join Waitlist' button on /bookings desk cards when booked, and build the /waitlist employee dashboard displaying active queues, anonymized positions, countdown timers, claim actions, and leave modals.

- **Covers:** R1, R2, R4, R5
- **Waits for:** S2, S3
- **Size:** medium

- Given a booked desk on /bookings, When an employee views the card, Then 'Join Waitlist' button is displayed with queue count tag.
- Given an employee with active waitlists on /waitlist, When rendered, Then desk name, date, anonymized queue position, and status are shown.
- Given an entry with status 'notified', When viewed on /waitlist, Then active countdown timer and 'Claim Desk' action button are shown.

### S6: Build workplace administrator waitlist management console

Build /admin/waitlists screen with table listing all queues filterable by desk, date, and status, admin cancellation actions with audit reason, and hold window duration configuration slider.

- **Covers:** R6, R7
- **Waits for:** S4
- **Size:** medium

- Given an admin viewing /admin/waitlists, When table loads, Then all waitlist entries across desks and dates are visible with employee identities.
- Given an admin, When clicking 'Remove' on an entry and providing a reason, Then entry is cancelled and queue updates.
- Given an admin, When adjusting the hold duration slider and clicking 'Save Configuration', Then settings update successfully.

## 10. Unit tests to write first

**S1**

- test_waitlist_schema_migration_creates_tables_and_indexes
- test_waitlist_settings_rejects_out_of_range_hold_duration

**S2**

- test_enqueue_waitlist_success_and_fifo_position
- test_enqueue_waitlist_rejects_duplicates_with_409
- test_enqueue_waitlist_rejects_self_booking_with_400
- test_delete_waitlist_entry_by_owner

**S3**

- test_cancellation_listener_notifies_first_in_queue
- test_claim_desk_within_hold_window_succeeds
- test_claim_desk_after_expiration_returns_410
- test_worker_cascades_to_next_candidate_on_expiry

**S4**

- test_admin_waitlists_endpoint_requires_admin_role
- test_admin_waitlists_returns_all_queues_with_identities
- test_update_waitlist_settings_success_and_range_validation

**S5**

- test_render_join_waitlist_button_on_booked_desk
- test_render_active_waitlist_card_with_countdown_timer
- test_leave_waitlist_triggers_leave_api

**S6**

- test_render_admin_waitlist_table_with_filters
- test_admin_remove_entry_action_calls_api
- test_admin_save_configuration_calls_settings_api

## 11. Risks

- The desks, bookings, and users database tables and API routes could not be inspected in existing code repositories because DeskFlow is a completely new greenfield application; any breaking schema differences in the core booking models will require adaptation.
- If email delivery experiences network delays or queue throttling, employees could miss the 15-minute claim window; real-time in-app alerts and browser notifications mitigate reliance on email delivery.
- Cancellation domain event delivery relies on the core reservation engine publishing reliably; dropped cancellation events will cause freed desks to sit unoccupied without triggering the waitlist cascade.
