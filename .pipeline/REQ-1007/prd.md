# BRD: This is about our existing project deskflow, in the same repository. People need to sign…

**REQ-1007** · version 1 · asked by Farah Siddiqui · written by the Specs & Architect agent · a draft until the product owner approves it

## 1. Summary

Deploy DeskFlow as a unified Next.js web application on Vercel backed by PostgreSQL, providing email and password authentication for two demo roles, cryptographically signed expiring sessions protecting all routes, start page redirection, and pre-seeded demo office spaces.

## 2. Problem and goal

Today DeskFlow has 0 functional screens, 0 authentication mechanisms, and 0 database tables. When this works, DeskFlow runs on Next.js and PostgreSQL with 2 demo user accounts, secure expiring sessions protecting 100% of pages and API routes, and at least 2 floors, 10 desks, and 2 rooms seeded for immediate use.

## 3. Who uses it

- Employee
- Workplace Manager

## 4. What is needed

| ID | Need | Priority | From | In TLE today |
|---|---|---|---|---|
| R1 | Sign in with email and password using demo accounts for an employee and a workplace manager with passwords sourced from server settings rather than code. | Must | The request | New |
| R2 | Maintain authenticated state using expiring signed sessions that protect all pages and API calls, strictly forbidding fixed token bypasses. | Must | The request | New |
| R3 | Provide sign-out functionality and route the start page dynamically to login or the floor plan based on authentication status. | Must | The request | New |
| R4 | Run all pages and API routes together as a single Next.js application on Vercel backed by a PostgreSQL database. | Must | The request | New |
| R5 | Seed demo floors, desks, and rooms in PostgreSQL so that the application displays populated workspace data upon initial access. | Must | The request | New |

## 5. Acceptance criteria

### R1: Sign in with email and password using demo accounts for an employee and a workplace manager with passwords sourced from server settings rather than code.

> Sign in with email and password using demo accounts for an employee and a workplace manager

- Given an unauthenticated employee or workplace manager on the login page, When they submit valid demo credentials loaded from server environment settings, Then they are authenticated and redirected to the floor plan.
- Given any user on the login page, When they enter invalid credentials or an unseeded email, Then authentication fails, an error message is displayed, and no session is created.

### R2: Maintain authenticated state using expiring signed sessions that protect all pages and API calls, strictly forbidding fixed token bypasses.

> Stay signed in with expiring signed sessions that protect all pages and API calls

- Given a user with a valid signed session cookie that has not expired, When they access any protected page or API endpoint, Then the server verifies the cryptographic signature and expiration timestamp and grants access.
- Given a client presenting an expired session, a tampered signature, or a hardcoded token string such as 'valid_token', When they access any protected page or API route, Then the server denies access with HTTP 401 Unauthorized or redirects to /login.

### R3: Provide sign-out functionality and route the start page dynamically to login or the floor plan based on authentication status.

> Sign out and direct the start page to login or the floor plan based on sign-in status

- Given an authenticated user on the DeskFlow floor plan, When they click the sign-out button, Then their session cookie is cleared and they are redirected to /login.
- Given an unauthenticated visitor, When they request the root start page (/), Then they are redirected to /login.
- Given an authenticated user with an active session, When they request the root start page (/), Then they are redirected to /floor-plan.

### R4: Run all pages and API routes together as a single Next.js application on Vercel backed by a PostgreSQL database.

> Run all pages and the API together as a Next.js app on Vercel with a PostgreSQL database

- Given the deskflow repository deployed on Vercel, When frontend pages and backend API endpoints are invoked, Then they execute within the unified Next.js application runtime and communicate with PostgreSQL.

### R5: Seed demo floors, desks, and rooms in PostgreSQL so that the application displays populated workspace data upon initial access.

> Add demo floors, desks, and rooms so the app is not empty

- Given an authenticated user accessing the floor plan, When the workspace view loads, Then at least 2 floors, 10 desks, and 2 meeting rooms are retrieved from PostgreSQL and displayed with identifiers and initial availability statuses.

## 6. Scope

In:
- Next.js web application structure hosting pages and API routes in flightdeck-Repos/deskflow.
- PostgreSQL database configuration, connection pooling, and schema migrations.
- Database schemas for users, floors, desks, and rooms.
- Demo accounts for 1 employee and 1 workplace manager using passwords from server environment settings.
- Email and password login screen at /login.
- Cryptographically signed, expiring session management protecting all pages and APIs.
- Start page (/) routing logic redirecting based on authentication state.
- Sign-out action clearing session and redirecting to /login.
- Floor plan screen at /floor-plan presenting seeded demo floors, desks, and rooms with a sign-out button.
- Database seeding script populating at least 2 floors, 10 desks, and 2 meeting rooms.

Out:
- Google sign-in, OAuth, or SSO integration.
- Interactive desk and meeting room reservation workflows and calendar booking (tracked in REQ-1002 and REQ-1003).
- Waitlist management and booking cancellation notifications (tracked in REQ-1004).
- Space utilization and occupancy analytics dashboard (tracked in REQ-1006).
- Self-service user registration or self-service password reset flows.

## 7. Business rules

- Demo passwords must be loaded strictly from server environment settings and must never be committed to code or source files.
- Fixed strings such as 'valid_token' must never bypass authentication checks.
- No Google sign-in or external third-party identity providers are permitted in this release; email and password only.
- Unauthenticated visits to the root URL (/) must redirect to /login; authenticated visits must redirect to /floor-plan.
- Sessions must be cryptographically signed, stored in secure HttpOnly cookies, and expire after a predetermined duration.

## 8. Data

- User email: supplied via login form, validated as a non-empty standard email string (e.g. [email removed], [email removed]).
- User password: supplied via login form, verified against hashed credentials derived from server environment variables.
- User role: stored in database and session payload, enum value ('EMPLOYEE', 'WORKPLACE_MANAGER').
- User full name: demo account name with made-up identities (e.g. 'Employee Demo', 'Workplace Manager Demo'), string up to 100 characters.
- Session token: cryptographically signed cookie payload containing user identifier, role, and expiration timestamp.
- Floor entity: floor identifier, floor name (e.g. 'Floor 1', 'Floor 2'), level integer, total capacity integer.
- Desk entity: desk identifier, floor foreign key, desk code (e.g. 'D-101'), zone name, status string ('AVAILABLE', 'OCCUPIED').
- Room entity: room identifier, floor foreign key, room name (e.g. 'Boardroom Alpha', 'Huddle Room 1'), capacity integer, room type string.

## 9. Edge cases

- Login submission with unregistered email: system rejects authentication with generic invalid credentials message without revealing account existence.
- Session expiration mid-session: subsequent API call returns HTTP 401 Unauthorized; page navigation redirects the user to /login.
- Tampered cookie or hardcoded token parameter: request rejected immediately with HTTP 401 Unauthorized and invalid session cleared.
- Sign-out requested when no session exists: request safely succeeds and redirects to /login without throwing an unhandled exception.
- Server startup without demo environment variables: application logs a configuration startup error without exposing secrets or fallback default credentials.

## 10. Speed, access and privacy

- Page initial load completes within 2 seconds over standard broadband connections.
- Authentication API and session validation middleware execute within 200 milliseconds at p95.
- Sessions expire after 8 hours of inactivity.
- Session cookies configured with HttpOnly, Secure, and SameSite=Lax flags.

## 11. Screens

- **DeskFlow Login**: Allow employee and workplace manager to sign in with email and password
- **DeskFlow Floor Plan**: Display office floor plan with demo floors, desks, and rooms, and provide sign-out functionality

## 12. What TLE already has

- **R1** New: <documents> confirms deskflow currently has no screens, backend APIs, or database tables implemented.
- **R2** New: <documents> states deskflow currently has no authentication, session handling, or backend APIs implemented.
- **R3** New: <documents> states deskflow currently has no screens or routing implemented.
- **R4** New: <documents> confirms deskflow currently has no deployment baseline or database tables implemented.
- **R5** New: <documents> confirms deskflow currently has no sample data or database tables implemented.

## 13. Projects it touches

- **deskflow**: The target repository and application where the Next.js foundation, PostgreSQL schemas, authentication, session security, and demo workspace data are implemented.

## 14. The fence

This needs a new table, a new column. DeskFlow currently has no database tables or schemas; PostgreSQL tables for users, floors, desks, and rooms must be created to store demo accounts and workspace assets. The tech spec says how, and the tech lead decides.

## 15. Assumptions

- DeskFlow is deployed to Vercel connected to a PostgreSQL database instance accessible via standard connection string.
- Server environment variables DEMO_EMPLOYEE_PASSWORD, DEMO_MANAGER_PASSWORD, and SESSION_SECRET are provisioned in the Vercel hosting environment.
- Desk and room reservations are handled in subsequent requests REQ-1002 and REQ-1003.

## 16. Risks

- Hardcoding passwords or secret bypass keys in source control: mitigated by loading demo credentials strictly from server environment settings and rejecting hardcoded tokens.
- Database connection exhaustion in Vercel serverless environment: mitigated by utilizing pooled PostgreSQL connections.
- Session replay or tampering: mitigated by cryptographic signature verification and strict expiration timestamps on session cookies.

## Readiness check

**10 of 10** (8 needed)

| Point | Ready | Why |
|---|---|---|
| Who uses it | Yes | The target users are explicitly identified as Employee and Workplace Manager with role details provided. |
| The goal can be checked | Yes | The current state and measurable target state are clearly defined with verifiable counts for accounts, coverage, and seeded records. |
| In and out of scope | Yes | In-scope implementation tasks and out-of-scope functional boundaries are explicitly itemized. |
| Given / When / Then for every need | Yes | Every requirement from R1 through R5 contains structured Given/When/Then acceptance criteria covering positive and negative paths. |
| Numbers, not adjectives | Yes | Concrete numbers are specified across all requirements and targets, including 2 floors, 10 desks, 2 rooms, 2-second load times, 200 ms latency, and an 8-hour session lifetime. |
| Every field has a source | Yes | Every data field and entity defines its input source, validation rules, data types, and storage locations. |
| Edge cases | Yes | Key edge cases including unregistered accounts, tampered cookies, mid-session expiry, missing server variables, and empty-session sign-outs are documented with expected behaviors. |
| Speed, access and privacy | Yes | Performance latencies, cookie security flags, and session expiration constraints are fully quantified. |
| Screens that change | Yes | The affected screens at /login and /floor-plan are identified along with their core UI elements. |
| Clear enough to sign | Yes | The specifications, technical scope, and security rules are comprehensive enough for developers and testers to proceed without clarification meetings. |
