# Test plan: Prevent double bookings and support recurring bookings

## In dev

- Unit tests for half-open interval overlap detection logic with touching boundaries, partial overlaps, and enclosed intervals.
- Unit tests for recurrence expansion generator validating day-of-week mapping and 90-day cutoff.
- Integration tests with testcontainers PostgreSQL verifying pg_advisory_xact_lock concurrency serialization.
- Route tests for POST /api/bookings and POST /api/bookings/recurring validating input schemas and HTTP error codes.
- Route tests for DELETE endpoints verifying ownership and workplace administrator authorization.

## In UAT

- Book Desk A for 09:00-12:00 and verify concurrent booking for Desk A at 10:00-11:00 is rejected with HTTP 409.
- Book Meeting Room 1 for 14:00-15:30 and verify back-to-back booking at 15:30-16:30 succeeds without conflict.
- Create recurring booking on Desk B for every Monday and Friday across 4 weeks and verify 8 confirmed occurrences appear.
- Pre-book one Friday in the series, trigger recurring dry-run validation, and confirm conflict drawer flags only that Friday.
- Cancel one occurrence of a recurring series and verify only that date is freed while other occurrences remain active.
- Cancel an entire recurring series from the management screen and verify all future occurrences update to cancelled.

## Load

Execute 200 concurrent booking requests targeting overlapping time slots on 10 desks using k6; verify exactly 1 booking succeeds per slot with zero duplicate bookings, and 95% of conflict responses complete under 100ms.

## Security

Run automated OWASP ZAP API scans, execute authorization matrix tests verifying non-owners cannot cancel other users' bookings without workplace_admin role, and test parameterized queries against SQL injection payloads.

> The hidden acceptance tests are written apart from this, by the Testing agent, and only QA sees them.
