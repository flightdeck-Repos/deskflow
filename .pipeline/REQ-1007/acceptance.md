# Acceptance criteria: This is about our existing project deskflow, in the same repository. People need to sign…

## R1: Sign in with email and password using demo accounts for an employee and a workplace manager with passwords sourced from server settings rather than code. (must)

- Given an unauthenticated employee or workplace manager on the login page, When they submit valid demo credentials loaded from server environment settings, Then they are authenticated and redirected to the floor plan.
- Given any user on the login page, When they enter invalid credentials or an unseeded email, Then authentication fails, an error message is displayed, and no session is created.

## R2: Maintain authenticated state using expiring signed sessions that protect all pages and API calls, strictly forbidding fixed token bypasses. (must)

- Given a user with a valid signed session cookie that has not expired, When they access any protected page or API endpoint, Then the server verifies the cryptographic signature and expiration timestamp and grants access.
- Given a client presenting an expired session, a tampered signature, or a hardcoded token string such as 'valid_token', When they access any protected page or API route, Then the server denies access with HTTP 401 Unauthorized or redirects to /login.

## R3: Provide sign-out functionality and route the start page dynamically to login or the floor plan based on authentication status. (must)

- Given an authenticated user on the DeskFlow floor plan, When they click the sign-out button, Then their session cookie is cleared and they are redirected to /login.
- Given an unauthenticated visitor, When they request the root start page (/), Then they are redirected to /login.
- Given an authenticated user with an active session, When they request the root start page (/), Then they are redirected to /floor-plan.

## R4: Run all pages and API routes together as a single Next.js application on Vercel backed by a PostgreSQL database. (must)

- Given the deskflow repository deployed on Vercel, When frontend pages and backend API endpoints are invoked, Then they execute within the unified Next.js application runtime and communicate with PostgreSQL.

## R5: Seed demo floors, desks, and rooms in PostgreSQL so that the application displays populated workspace data upon initial access. (must)

- Given an authenticated user accessing the floor plan, When the workspace view loads, Then at least 2 floors, 10 desks, and 2 meeting rooms are retrieved from PostgreSQL and displayed with identifiers and initial availability statuses.
