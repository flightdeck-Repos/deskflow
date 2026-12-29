# Test plan: This is about our existing project deskflow, in the same repository. People need to sign…

## In dev

- Unit tests for session token signing, HMAC-SHA256 signature verification, and expiration timestamp checks.
- Unit tests for password hashing and verification against server environment variables.
- Integration tests for POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me, and GET /api/workspace using test database.
- Middleware routing tests checking redirection from / to /login and /floor-plan based on session presence.
- React Testing Library tests for /login (empty, loading, invalid credential error states) and /floor-plan (loading skeleton, empty, error, and populated states).

## In UAT

- Employee login flow: open /login, enter demo employee email and password, verify redirection to /floor-plan and employee badge display.
- Workplace Manager login flow: open /login, enter demo manager email and password, verify redirection to /floor-plan and manager badge display.
- Invalid credentials check: attempt login with wrong password and verify generic error alert is displayed.
- Start page routing check: visit / while signed out and verify redirect to /login; visit / while signed in and verify redirect to /floor-plan.
- Sign out check: click sign out on /floor-plan and verify immediate redirect to /login and session cookie removal.
- Workspace data verification: confirm 2 floors, 10 desks, and 2 meeting rooms appear with their codes, zones, and availability statuses.

## Load

Simulate 50 concurrent login requests and 200 concurrent floor plan workspace fetches using k6 or Autocannon; verify p95 latency remains under 200 ms and PostgreSQL connection pool remains within capacity limits without connection timeout errors.

## Security

Attempt access with forged or modified session cookie signatures to verify immediate HTTP 401 rejection; submit 'valid_token' string in Authorization header and cookies to verify fixed token bypass is strictly rejected; verify HttpOnly, Secure, and SameSite attributes on cookies; verify DEMO_EMPLOYEE_PASSWORD and DEMO_MANAGER_PASSWORD do not appear in client-side JavaScript bundles.

> The hidden acceptance tests are written apart from this, by the Testing agent, and only QA sees them.
