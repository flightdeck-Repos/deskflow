# Test plan: Notify waitlisted users when a booked desk becomes free

## In dev

- Unit tests for FIFO queue ordering, duplicate rejection, and self-booking prevention
- Unit tests for desk cancellation domain event listener and hold expiration worker
- Integration tests for row-level locking on desk claim endpoints under concurrent requests
- API schema validation tests verifying rejection of unknown fields and invalid ranges

## In UAT

- Employee joins waitlist for booked desk on /bookings and verifies anonymized queue position on /waitlist
- Admin cancels active desk reservation and employee receives availability email and in-app notification within 60s
- Employee claims freed desk within hold window and verifies booking confirmation
- Employee lets hold window expire and verifies cascade notification to next queued employee
- Admin inspects /admin/waitlists, modifies hold window duration, and cancels a waitlist entry with audit logging

## Load

Simulate 100 concurrent waitlist join requests on a single desk to verify FIFO ordering and strict 500-entry capacity limit with p95 latency under 500ms.

## Security

Penetration tests verifying non-admin access rejection (HTTP 403) on /admin endpoints, object-level authorization preventing cancellation of other users' entries, parameter tampering resistance, and masking of employee PII in employee-facing endpoints.

> The hidden acceptance tests are written apart from this, by the Testing agent, and only QA sees them.
