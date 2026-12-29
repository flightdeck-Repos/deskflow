# context.md for REQ-1007

From flightdeck-Repos/deskflow at 9ff49f7769.

## Edit

- `src/lib/db/pool.ts`: New file in src/lib/db/ to establish a resilient pg.Pool connection module for PostgreSQL with parameterized queries
- `src/lib/db/schema.sql`: New file in src/lib/db/ containing DDL schema for users, floors, desks, and rooms tables with constraints and indexes
- `src/lib/db/seed.ts`: New file in src/lib/db/ to implement idempotent database seeding for demo employee and manager accounts, floors, desks, and rooms using environment variables
- `src/lib/auth/session.ts`: New file in src/lib/auth/ implementing HMAC-SHA256 session token creation, verification, and cookie serialization with 8-hour expiry
- `src/lib/auth/passwords.ts`: New file in src/lib/auth/ implementing password hashing and verification using bcrypt
- `src/app/api/auth/login/route.ts`: New file in src/app/api/auth/login/ to handle POST /api/auth/login, validate credentials against PostgreSQL, and issue deskflow_session cookie
- `src/app/api/auth/logout/route.ts`: New file in src/app/api/auth/logout/ to handle POST /api/auth/logout and clear deskflow_session cookie
- `src/app/api/auth/me/route.ts`: New file in src/app/api/auth/me/ to handle GET /api/auth/me and return authenticated user details from session cookie
- `src/app/api/workspace/route.ts`: New file in src/app/api/workspace/ to handle GET /api/workspace and return floors, desks, and meeting rooms data
- `src/middleware.ts`: Update existing middleware to inspect deskflow_session cookie, redirect unauthenticated requests from / to /login, redirect authenticated requests from / to /floor-plan, protect workspace routes, and reject bypass tokens
- `src/app/(auth)/login/page.tsx`: New file in src/app/(auth)/login/ providing the login screen with email and password inputs, demo account hints, and error alerts
- `src/app/(dashboard)/floor-plan/page.tsx`: Update existing floor plan screen to integrate seeded workspace data, authentication state, and header sign-out functionality
- `src/components/LoginForm.tsx`: New file in src/components/ providing the login form component with validation and loading states
- `src/components/FloorPlanView.tsx`: New file in src/components/ providing the interactive floor plan view component
- `src/components/Header.tsx`: New file in src/components/ providing navigation header with user identity badge and sign-out button
- `package.json`: Add required production dependencies zod and bcryptjs for input validation and password hashing

## Conventions

- Next.js App Router with React and TypeScript, using @/* import path aliases mapping to ./src/*
- All PostgreSQL queries must use parameterized SQL ($1, $2) via pg.Pool without raw string interpolation
- Strict four-layer validation with Zod schemas using .strict() mode to reject unknown input fields and bounded payloads (email max 255 chars, password max 128 chars)
- HMAC-SHA256 session tokens stored in deskflow_session cookie configured with HttpOnly, Secure (in production), SameSite=Lax, Path=/, and an 8-hour expiry
- No secrets committed to source code; server-side environment variables DEMO_EMPLOYEE_PASSWORD, DEMO_MANAGER_PASSWORD, and SESSION_SECRET must never carry NEXT_PUBLIC_ prefixes
- Edge/server middleware route protection executing redirects before page rendering to eliminate layout flash
- Generic authentication failure messages (Invalid email or password) to prevent account enumeration

## Tables

- users: id (UUID PK), email (VARCHAR 255 UNIQUE), password_hash (VARCHAR 255), name (VARCHAR 100), role (VARCHAR 30), created_at (TIMESTAMPTZ), updated_at (TIMESTAMPTZ)
- floors: id (UUID PK), name (VARCHAR 50), level (INT UNIQUE), capacity (INT), created_at (TIMESTAMPTZ)
- desks: id (UUID PK), floor_id (UUID FK referencing floors.id ON DELETE CASCADE), code (VARCHAR 20 UNIQUE), zone (VARCHAR 50), status (VARCHAR 20 DEFAULT 'AVAILABLE'), created_at (TIMESTAMPTZ)
- rooms: id (UUID PK), floor_id (UUID FK referencing floors.id ON DELETE CASCADE), name (VARCHAR 100), capacity (INT), room_type (VARCHAR 50), created_at (TIMESTAMPTZ)
- existing Prisma tables: floors, desks, meeting_rooms, bookings, recurring_series, booking_audit_logs

## Who else uses this

- src/app.ts, src/routes/floor-router.ts, and src/routes/booking-router.ts: Express API routes reading floors, desks, meeting_rooms, and bookings
- src/services/floor-service.ts and src/services/booking-service.ts: core business services calculating space availability and managing reservations
- src/lib/auth/rbac.ts: Bearer JWT validation middleware for Express API routes
- src/components/floor-plan/FloorCanvas.tsx, DeskNode.tsx, and RoomNode.tsx: UI components rendering floor layouts and desk/room markers

## Keep green

- __tests__/floor-plan-ui.test.ts: interactive floor plan UI acceptance tests, SVG desk rendering, and modal booking flows
- __tests__/floor-api.test.ts: floor layout retrieval and availability checking endpoints
- __tests__/booking-api.test.ts: desk and room booking creation and listing endpoints
- __tests__/recurring-booking.test.ts and __tests__/recurring-cancellation.test.ts: recurring series generation and conflict validation
- __tests__/schema-and-concurrency.test.ts: database schema constraints and concurrency overlap exclusion rules
- __tests__/calendar-ui.test.ts, __tests__/my-bookings-management-ui.test.ts, and __tests__/recurring-reservation-ui.test.ts: calendar and user booking dashboard views
- npm run typecheck: TypeScript compiler check without emitting files
- npm run lint: ESLint code quality gates

## The fence

Approved at H2: DeskFlow currently has no database tables or schemas; PostgreSQL tables for users, floors, desks, and rooms must be created to store demo accounts and workspace assets.

## Not known

- Live Vercel PostgreSQL database instance credentials and connection pooling limits
- Values of DEMO_EMPLOYEE_PASSWORD, DEMO_MANAGER_PASSWORD, and SESSION_SECRET to be configured in Vercel environment settings
- Whether migration strategy will exclusively use Prisma migrate deploy or standalone SQL execution via pg.Pool during deployment pipelines
- Project memory was uninitialized for deskflow at start of run
