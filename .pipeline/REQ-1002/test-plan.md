# Test plan: Reserve desks and rooms using an interactive floor plan and booking calendar

## In dev

- Unit tests for Zod validation schemas ensuring duration (30m to 8h) and operating hours (08:00 to 20:00) boundaries.
- Unit tests for PII masking utility verifying email and phone fields are stripped from peer responses.
- Integration tests with Supertest against local PostgreSQL container for transactional concurrency locks on POST /api/v1/bookings.
- React Testing Library tests for FloorCanvas pan/zoom interactions and BookingModal submission flows.

## In UAT

- End-to-end testing with Playwright for desk and meeting room reservation user flows across Chrome, Safari, and mobile viewports.
- Role-based authorization testing verifying standard employees cannot perform administrative cancellations.
- Empty state testing on unconfigured floors verifying display of 'No desks configured for this floor'.
- Verification that colleague bookings display name only with zero email or phone exposure.

## Load

Execute k6 load test simulating 50 concurrent users making reservations simultaneously to verify p95 latency under 500ms and 100% prevention of double bookings via 409 Conflict responses.

## Security

Run OWASP ZAP automated scan on DeskFlow routes and verify rejection of unauthorized access (401), privilege escalation attempts (403), and payload injection attacks.

> The hidden acceptance tests are written apart from this, by the Testing agent, and only QA sees them.
