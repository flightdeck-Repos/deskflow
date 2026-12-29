## S1: Create PostgreSQL database schema and connection pool

- Verify pool connects to PostgreSQL and creates users, floors, desks, and rooms tables without errors.

## S2: Implement database seeding for demo accounts and office spaces

- Verify seed script inserts exactly 2 demo users, 2 floors, 10 desks, and 2 rooms with correct foreign key relations.

## S3: Build session management and authentication API endpoints

- Verify POST /api/auth/login issues a cryptographically signed cookie that passes signature verification and expires in 8 hours.

## S4: Implement route protection middleware and dynamic start page redirection

- Verify middleware redirects root path / to /login when no session cookie is present and to /floor-plan when a valid session cookie is present.

## S5: Build workspace data API, login page, and floor plan interface

- Verify /login handles error states and successful submission, and /floor-plan renders desk and room components loaded from /api/workspace.
