# context.md for REQ-1002

From flightdeck-Repos/deskflow at c698bf3258.

## Edit

- `apps/deskflow/prisma/schema.prisma`: Define database schema and migrations for floors, desks, meeting_rooms, bookings, and booking_audit_logs tables with constraints and indexes
- `apps/deskflow/src/lib/db/prisma.ts`: Initialize Prisma database client with PostgreSQL connection pooling
- `apps/deskflow/src/lib/auth/rbac.ts`: Validate TLE SSO Bearer JWT tokens and enforce role-based access permissions for employees and workplace managers
- `apps/deskflow/src/lib/validators/booking.ts`: Define Zod validation schemas for booking creation, time intervals (08:00-20:00), 30m-8h durations, and cancellation payloads
- `apps/deskflow/src/app/api/v1/floors/route.ts`: Implement GET endpoint returning active office floors and space metadata
- `apps/deskflow/src/app/api/v1/floors/[id]/layout/route.ts`: Implement GET endpoint returning vector SVG coordinates, desk boundaries, and meeting room geometries
- `apps/deskflow/src/app/api/v1/floors/[id]/availability/route.ts`: Implement GET endpoint returning real-time space availability with server-side employee PII masking
- `apps/deskflow/src/app/api/v1/bookings/route.ts`: Implement POST endpoint to create desk or room bookings using transactional row-level locking to prevent double bookings
- `apps/deskflow/src/app/api/v1/bookings/my/route.ts`: Implement GET endpoint returning user-specific active, upcoming, and past reservations
- `apps/deskflow/src/app/api/v1/bookings/[id]/route.ts`: Implement DELETE endpoint supporting self-service employee cancellation and manager administrative cancellation with audit logging
- `apps/deskflow/src/app/(dashboard)/floor-plan/page.tsx`: Implement interactive floor plan screen with floor selector, interval bar, and space inspection panel
- `apps/deskflow/src/components/floor-plan/`: Implement FloorCanvas, DeskNode, RoomNode, and BookingModal SVG and interactive UI components
- `apps/deskflow/src/app/(dashboard)/bookings/page.tsx`: Implement bookings calendar screen with schedule grid, My Bookings view, and manager administrative panel
- `apps/deskflow/src/components/calendar/`: Implement DatePickerBar, ScheduleGrid, and BookingCard components for timeline scheduling

## Conventions

- Next.js 14 App Router application structure using TypeScript and Tailwind CSS
- REST API route handlers located in apps/deskflow/src/app/api/v1/
- Strict Zod request schema validation rejecting unexpected input fields with 400 Bad Request
- Prisma ORM with PostgreSQL 15 parameterized queries for database operations
- PostgreSQL transactional row-level locking (SELECT ... FOR UPDATE) to eliminate double bookings
- Strict server-side response serialization to mask colleague contact details (DPDP privacy compliance)
- Append-only booking_audit_logs recording creations, cancellations, and manager overrides

## Tables

- floors: id (UUID PK), building_name (string), floor_number (integer), name (string), layout_svg_url (string), is_active (boolean), created_at (timestamp)
- desks: id (UUID PK), floor_id (UUID FK), code (string), x_pos (float), y_pos (float), width (float), height (float), is_active (boolean), created_at (timestamp)
- meeting_rooms: id (UUID PK), floor_id (UUID FK), name (string), capacity (integer), x_pos (float), y_pos (float), width (float), height (float), is_active (boolean), created_at (timestamp)
- bookings: id (UUID PK), user_id (string/UUID), resource_type (string), resource_id (UUID), floor_id (UUID FK), booking_date (date), start_time (time), end_time (time), status (string), cancellation_reason (string), cancelled_by (string), cancelled_at (timestamp), created_at (timestamp)
- booking_audit_logs: id (UUID PK), booking_id (UUID FK), action (string), performed_by (string), performed_by_role (string), reason (string), created_at (timestamp)

## Who else uses this

- deskflow-5: Administrative panel and APIs for configuring floors, desks, rooms, and permissions
- deskflow-4: Workplace analytics dashboard aggregating space occupancy and utilization metrics
- deskflow-3: Recurring reservation automation and extended conflict detection engine
- deskflow-2: Waitlist queue management and notification triggers on booking cancellations
- TLE SSO Service: Authentication provider issuing JWT tokens with employee and workplace_manager role claims

## Keep green

- Prisma database migrations creating all 5 tables with proper foreign keys and index constraints
- Zero double bookings: concurrent booking attempts on the same space and time slot must return 201 for winner and 409 Conflict for duplicate
- Server-side PII masking: GET /api/v1/floors/:id/availability must never return employee email or phone numbers
- RBAC authorization: standard employees must receive 403 Forbidden when attempting to cancel another user's reservation
- Operating hours & duration enforcement: reservations outside 08:00-20:00 or shorter than 30m / longer than 8h must be rejected
- Vector layout API: GET /api/v1/floors/:id/layout must deliver valid coordinate geometry for SVG floor canvas rendering

## The fence

Approved at H2: DeskFlow is a brand new application for smart office seat and room booking; no desk or room booking tables, routes, or repositories exist in TLE systems.

## Not known

- Repository is freshly initialized with README.md; package.json, build configs, and CI/CD pipelines are not yet committed
- Specific JWT secret and session cookie configurations for TLE SSO integration across environments
- Production PostgreSQL connection string and AWS Aurora cluster pooling parameters
