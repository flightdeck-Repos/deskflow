# Tech spec: This is about our existing project deskflow, in the same repository. People need to sign…

**REQ-1007** · version 1 · for the BRD version 1 · written by the Specs & Architect agent · a draft until the tech lead approves it

## 1. Approach

DeskFlow is implemented as a unified full-stack Next.js application with TypeScript and Tailwind CSS deployed on Vercel, connecting to a PostgreSQL database via node-postgres (pg) connection pooling. Because DeskFlow currently contains 0 functional screens, 0 API routes, and 0 database tables, this release lays the foundational architecture: PostgreSQL tables for users, floors, desks, and rooms; an idempotent seeding utility populating 2 demo accounts with passwords loaded from server environment settings alongside 2 floors, 10 desks, and 2 meeting rooms; cryptographically signed HMAC-SHA256 session cookies with an 8-hour expiry; Next.js edge/server middleware enforcing route protection and root redirection; and dedicated login and floor-plan user interfaces.

## 2. Architecture

### DeskFlow Unified Architecture

#### 1. Parts and Runtimes
- **Next.js App Router**: Hosts UI pages (`/login`, `/floor-plan`, `/`) and serverless API handlers under `/api/*` on Vercel.
- **Route Middleware (`middleware.ts`)**: Executes at edge/server boundary to inspect `deskflow_session` cookies, protect private routes, reject tampered tokens, and redirect `/`.
- **PostgreSQL Database**: Relational storage maintaining `users`, `floors`, `desks`, and `rooms` tables with SSL/TLS encryption.
- **Database Pool & Seeder CLI**: Node-based migration and seeding runner executing idempotent DDL and pre-populating demo assets.

#### 2. Stack
- Framework: Next.js 14+ (App Router)
- Language: TypeScript 5+
- Styling: Tailwind CSS
- Database Driver: `pg` (node-postgres) with connection pooling
- Validation: `zod`
- Crypto: Node.js `crypto` (HMAC-SHA256 session signatures) and `bcryptjs` (password hashing)
- Hosting: Vercel Serverless Functions + Managed PostgreSQL

#### 3. Folder Structure
```
flightdeck-Repos/deskflow/
├── src/
│ ├── app/
│ │ ├── (auth)/
│ │ │ └── login/
│ │ │ └── page.tsx
│ │ ├── (workspace)/
│ │ │ └── floor-plan/
│ │ │ └── page.tsx
│ │ ├── api/
│ │ │ ├── auth/
│ │ │ │ ├── login/route.ts
│ │ │ │ ├── logout/route.ts
│ │ │ │ └── me/route.ts
│ │ │ └── workspace/
│ │ │ └── route.ts
│ │ ├── layout.tsx
│ │ ├── page.tsx
│ │ └── globals.css
│ ├── components/
│ │ ├── LoginForm.tsx
│ │ ├── FloorPlanView.tsx
│ │ └── Header.tsx
│ ├── lib/
│ │ ├── auth/
│ │ │ ├── session.ts
│ │ │ └── passwords.ts
│ │ └── db/
│ │ ├── pool.ts
│ │ ├── schema.sql
│ │ └── seed.ts
│ └── middleware.ts
├── scripts/
│ ├── migrate.ts
│ └── seed.ts
├── package.json
├── tsconfig.json
└── tailwind.config.ts
```

#### 4. Environments
- **Development**: Local Node.js runtime connected to local PostgreSQL database via `DATABASE_URL`.
- **Staging / Preview**: Vercel Preview deployments connected to staging PostgreSQL database.
- **Production**: Vercel Production deployment connected to managed PostgreSQL cluster with SSL/TLS pooling.

## 3. ui/

| Screen | Change | States |
|---|---|---|
| PAGE /login | Create login page with email and password input fields, role demo hints, submit button, and error alerts. | empty: blank email and password inputs with focused email field; error: red banner displaying 'Invalid email or password' or field validation errors; loading: submit button disabled with loading spinner and 'Signing in...' text; phone: responsive single-column layout centered with full-width 44px tap targets. |
| PAGE /floor-plan | Create workspace floor plan view displaying seeded floors, interactive desk badges (code, zone, status), meeting room cards (capacity, type), user identity badge, and a sign-out button. | empty: 'No workspace areas configured' empty illustration; error: banner displaying 'Failed to load workspace data' with a 'Retry' button; loading: pulsing skeleton cards for floors, desks, and rooms; phone: vertically stacked floor sections with horizontally scrollable desk grid. |

## 4. api/

### `POST /api/auth/login`

Validates demo user credentials against PostgreSQL, verifies password hash derived from server environment settings, and issues a cryptographically signed session cookie.

- **Who:** Public unauthenticated clients; validated via Zod schema and rate-limited at the edge.
- **Input:** JSON object with non-empty email string (max 255 chars) and password string (max 128 chars).
- **Output:** HTTP 200 with JSON { success: true, user: { id: string, email: string, name: string, role: string } } and Set-Cookie header for deskflow_session (HttpOnly, Secure, SameSite=Lax, Max-Age=28800).
- **Errors:** HTTP 400 Bad Request for malformed JSON or invalid schema; HTTP 401 Unauthorized for incorrect credentials or unseeded accounts; HTTP 500 Internal Server Error for database or signing failures.

### `POST /api/auth/logout`

Clears the deskflow_session cookie by setting Max-Age=0 and an expiration date in the past.

- **Who:** Any client; safe idempotent operation requiring no previous session.
- **Input:** Empty body.
- **Output:** HTTP 200 with JSON { success: true, message: 'Signed out successfully' } and Set-Cookie header clearing deskflow_session.
- **Errors:** HTTP 500 Internal Server Error for unexpected server failures.

### `GET /api/auth/me`

Returns the authenticated user profile derived from the validated session cookie.

- **Who:** Authenticated users only; validated via server-side session signature verification.
- **Input:** deskflow_session cookie via request headers.
- **Output:** HTTP 200 with JSON { user: { id: string, email: string, name: string, role: string } }.
- **Errors:** HTTP 401 Unauthorized if cookie is missing, expired, tampered, or uses a hardcoded bypass token.

### `GET /api/workspace`

Retrieves seeded workspace layout data including floors, desks, and meeting rooms.

- **Who:** Authenticated Employee or Workplace Manager roles; checked via session cookie verification.
- **Input:** deskflow_session cookie via request headers.
- **Output:** HTTP 200 with JSON { floors: [{ id: string, name: string, level: number, capacity: number }], desks: [{ id: string, floor_id: string, code: string, zone: string, status: string }], rooms: [{ id: string, floor_id: string, name: string, capacity: number, room_type: string }] }.
- **Errors:** HTTP 401 Unauthorized if unauthenticated; HTTP 500 Internal Server Error on database query failure.

## 5. Data

| Table | Use | Change | Undo |
|---|---|---|---|
| users | Read during login and session validation; written during database seeding. Columns: id (UUID PK), email (VARCHAR 255 UNIQUE), password_hash (VARCHAR 255), name (VARCHAR 100), role (VARCHAR 30), created_at (TIMESTAMPTZ), updated_at (TIMESTAMPTZ). | New table | DROP TABLE IF EXISTS users CASCADE; |
| floors | Read by workspace API and floor plan screen; written during database seeding. Columns: id (UUID PK), name (VARCHAR 50), level (INT UNIQUE), capacity (INT), created_at (TIMESTAMPTZ). | New table | DROP TABLE IF EXISTS floors CASCADE; |
| desks | Read by workspace API and floor plan screen; written during database seeding. Columns: id (UUID PK), floor_id (UUID FK -> floors.id), code (VARCHAR 20 UNIQUE), zone (VARCHAR 50), status (VARCHAR 20 DEFAULT 'AVAILABLE'), created_at (TIMESTAMPTZ). | New table | DROP TABLE IF EXISTS desks CASCADE; |
| rooms | Read by workspace API and floor plan screen; written during database seeding. Columns: id (UUID PK), floor_id (UUID FK -> floors.id), name (VARCHAR 100), capacity (INT), room_type (VARCHAR 50), created_at (TIMESTAMPTZ). | New table | DROP TABLE IF EXISTS rooms CASCADE; |

## 6. Decisions

| Decision | Choice | Why |
|---|---|---|
| Session storage and token mechanism | HMAC-SHA256 cryptographically signed session cookies containing user ID, role, and an 8-hour expiration timestamp, stored with HttpOnly, Secure, SameSite=Lax flags. | Prevents client-side script access (SEC-a), ensures tamper-resistance without maintaining stateful server-side token tables on Vercel serverless functions, and rejects hardcoded bypass tokens like 'valid_token'. |
| Database access layer | Direct connection pooling using node-postgres (pg.Pool) with strict parameterized queries ($1, $2). | Avoids heavy ORM overhead in Vercel serverless execution, ensures 100% compliance with DB-a (parameterized queries only), and provides full control over connection lifecycles. |
| Demo credentials isolation | Derive demo passwords from server environment variables DEMO_EMPLOYEE_PASSWORD and DEMO_MANAGER_PASSWORD, hashed with bcrypt at seed/runtime. | Complies with R1 and SEC-a by ensuring no plaintext passwords or default credentials are ever committed to the repository. |
| Start page redirection architecture | Edge/Node middleware checking request cookies on route '/' and executing server-side redirects to '/floor-plan' (authenticated) or '/login' (unauthenticated). | Eliminates client-side layout flashing, guarantees immediate 307/302 redirection before page rendering, and satisfies R3. |

## 7. Security

- No secrets on the client: DEMO_EMPLOYEE_PASSWORD, DEMO_MANAGER_PASSWORD, and SESSION_SECRET are server-only environment variables never exposed with NEXT_PUBLIC_ prefixes.
- Cryptographically signed session cookies using HMAC-SHA256 with strict expiration timestamp checks (8 hours) and absolute rejection of mock tokens such as 'valid_token'.
- Cookies configured with HttpOnly, Secure (in production), SameSite=Lax, and Path=/ attributes to mitigate XSS and CSRF token extraction.
- Server-side authorization enforced on every protected page and API route through middleware and route handler session guards.
- All database operations executed via parameterized SQL queries to eliminate SQL injection vulnerabilities.
- Generic authentication failure responses ('Invalid email or password') to protect against account enumeration attacks.

## 8. TLE’s standards

| Standard | How it is met |
|---|---|
| SEC-a | Server credentials DEMO_EMPLOYEE_PASSWORD, DEMO_MANAGER_PASSWORD, and SESSION_SECRET are kept strictly in server-side environment configurations; zero secret keys or password strings exist in frontend bundles or client code. |
| SEC-b | Server-side authorisation is enforced on all protected endpoints (/api/workspace, /api/auth/me) and pages (/floor-plan) by verifying the signed session cookie in middleware and route handlers before accessing data. |
| SEC-c | OWASP API Top 10 vulnerabilities are addressed: parameterized SQL queries prevent injection (A03), cryptographically signed expiring cookies with no bypass tokens prevent broken authentication (A07), and Zod validation prevents mass assignment. |
| DB-a | All PostgreSQL queries in DeskFlow use parameterized queries ($1, $2, ...) via pg.query(text, params), preventing dynamic SQL string concatenation. |
| DB-b | PostgreSQL database instance is configured behind private network access or SSL/TLS enforced connections requiring authenticated database credentials. |
| DB-c | Data schema is normalized to Third Normal Form (3NF) across users, floors, desks, and rooms, eliminating data duplication and transitive functional dependencies. |
| DB-d | Foreign keys are explicitly defined: desks.floor_id REFERENCES floors(id) ON DELETE CASCADE and rooms.floor_id REFERENCES floors(id) ON DELETE CASCADE. |
| DB-e | Indexes are defined for every served query: UNIQUE index on users.email serves login lookups, UNIQUE index on floors.level serves floor order lookups, UNIQUE index on desks.code serves desk identification, and INDEX on desks(floor_id) and rooms(floor_id) serve workspace floor rendering. |
| DB-f | The application connects using a dedicated PostgreSQL role granted only SELECT, INSERT, UPDATE, DELETE permissions on application tables without SUPERUSER or DDL drop permissions. |
| VAL-a | Four validation layers are implemented: protocol layer (HTTP method and JSON Content-Type checking), structural layer (Zod schema schema validation), data type/size layer (email format, string max lengths), and business logic layer (password hash verification). |
| VAL-b | Zod schemas on all API inputs use .strict() mode to reject payloads containing unknown or unexpected fields. |
| VAL-c | Request bodies are bounded to a maximum of 16KB; user input lengths are constrained (email max 255 chars, password max 128 chars). |

24 of the 62 standards were not checked: their wording is not in FlightDeck.

## 9. Stories

### S1: Create PostgreSQL database schema and connection pool

Establish the database foundation for DeskFlow by defining migration scripts for users, floors, desks, and rooms tables with appropriate primary keys, foreign keys, and indexes, along with a resilient pg.Pool connection module.

- **Covers:** R4
- **Waits for:** nothing
- **Size:** medium

- Given a clean PostgreSQL database, When migration scripts execute, Then users, floors, desks, and rooms tables are created with proper column constraints and foreign keys.
- Given application code executing queries, When the database pool is invoked, Then queries execute using parameterized SQL and connections release back to the pool.

### S2: Implement database seeding for demo accounts and office spaces

Create an idempotent database seeding script that reads DEMO_EMPLOYEE_PASSWORD and DEMO_MANAGER_PASSWORD from server environment variables, hashes them, inserts 2 demo users (1 Employee, 1 Workplace Manager), and populates at least 2 floors, 10 desks, and 2 meeting rooms.

- **Covers:** R1, R5
- **Waits for:** S1
- **Size:** small

- Given DEMO_EMPLOYEE_PASSWORD and DEMO_MANAGER_PASSWORD are set in the server environment, When the seed script runs, Then 2 demo users with hashed credentials, at least 2 floors, 10 desks, and 2 meeting rooms exist in PostgreSQL.
- Given the seed script runs multiple times, When inspecting the database, Then records are updated or preserved without duplicate key violations.

### S3: Build session management and authentication API endpoints

Implement HMAC-SHA256 session token generation and verification utilities along with API route handlers for POST /api/auth/login, POST /api/auth/logout, and GET /api/auth/me, strictly forbidding fixed token bypasses.

- **Covers:** R1, R2, R4
- **Waits for:** S1, S2
- **Size:** medium

- Given valid demo credentials in POST /api/auth/login, When submitted, Then the API returns HTTP 200 and sets an 8-hour HttpOnly Secure deskflow_session cookie.
- Given an invalid password or hardcoded token like 'valid_token', When authenticating or calling GET /api/auth/me, Then access is denied with HTTP 401 Unauthorized.
- Given a call to POST /api/auth/logout, When received, Then the deskflow_session cookie is cleared and HTTP 200 is returned.

### S4: Implement route protection middleware and dynamic start page redirection

Create Next.js middleware that validates the deskflow_session cookie for all protected paths, redirects unauthenticated requests from '/' to '/login', redirects authenticated requests from '/' to '/floor-plan', and denies invalid or hardcoded tokens.

- **Covers:** R2, R3
- **Waits for:** S3
- **Size:** small

- Given an unauthenticated visitor requesting /, When intercepted by middleware, Then the request is redirected to /login.
- Given an authenticated user with a valid signed session requesting /, When intercepted by middleware, Then the request is redirected to /floor-plan.
- Given a request presenting a tampered cookie or 'valid_token' header, When accessing protected routes, Then the user is redirected to /login or denied with HTTP 401.

### S5: Build workspace data API, login page, and floor plan interface

Implement GET /api/workspace and construct the user interface pages: the login form at /login and the interactive floor plan at /floor-plan displaying seeded floors, desks, and rooms with a header sign-out button.

- **Covers:** R1, R3, R5
- **Waits for:** S3, S4
- **Size:** medium

- Given an unauthenticated user on /login, When submitting valid demo credentials, Then the user is authenticated and navigated to /floor-plan.
- Given an authenticated user on /floor-plan, When the page loads, Then at least 2 floors, 10 desks, and 2 meeting rooms retrieved from PostgreSQL are rendered.
- Given an authenticated user on /floor-plan, When clicking the sign-out button, Then POST /api/auth/logout is triggered, the session is cleared, and the user is redirected to /login.

## 10. Unit tests to write first

**S1**

- Verify pool connects to PostgreSQL and creates users, floors, desks, and rooms tables without errors.

**S2**

- Verify seed script inserts exactly 2 demo users, 2 floors, 10 desks, and 2 rooms with correct foreign key relations.

**S3**

- Verify POST /api/auth/login issues a cryptographically signed cookie that passes signature verification and expires in 8 hours.

**S4**

- Verify middleware redirects root path / to /login when no session cookie is present and to /floor-plan when a valid session cookie is present.

**S5**

- Verify /login handles error states and successful submission, and /floor-plan renders desk and room components loaded from /api/workspace.

## 11. Risks

- Tables users, floors, desks, rooms and routes /api/auth/login, /api/auth/logout, /api/auth/me, /api/workspace were not found in the deskflow repository during catalog lookup; they are newly introduced database entities and application endpoints under the fence.
- PostgreSQL connection exhaustion in Vercel serverless environment under sudden traffic spikes; mitigated by configuring connection pooling parameters and max connection limits on pg.Pool.
- Missing environment variables (DEMO_EMPLOYEE_PASSWORD, DEMO_MANAGER_PASSWORD, SESSION_SECRET) during initial deployment preventing login; mitigated by fail-fast startup checks logging descriptive configuration errors.
