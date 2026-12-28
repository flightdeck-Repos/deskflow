# BRD: Prevent double bookings and support recurring bookings

**REQ-1003** · version 2 · asked by Asha Menon · written by the Specs & Architect agent · a draft until the product owner approves it

## 1. Summary

Prevent overlapping desk and room reservations with automated conflict detection and enable employees to book recurring schedules such as weekly on Monday or Friday.

## 2. Problem and goal

Today, employees manually coordinate office desk and room reservations via spreadsheets and chat messages, resulting in 100% manual overhead and recurring double bookings. When this works, DeskFlow automatically rejects overlapping slots to achieve 0 double bookings across seats and meeting rooms while allowing employees to book recurring schedules up to 90 days in advance.

## 3. Who uses it

- Employees
- Workplace Administrators

## 4. What is needed

| ID | Need | Priority | From | In TLE today |
|---|---|---|---|---|
| R1 | Detect and reject overlapping desk reservation requests to prevent double bookings. | Must | The request | New |
| R2 | Detect and reject overlapping meeting room reservation requests to prevent double bookings. | Must | The request | New |
| R3 | Support creating recurring reservations on repeating weekly days such as every Monday or Friday over a defined date range. | Must | The request | New |
| R4 | Validate all occurrences of a recurring booking series against existing reservations and report any conflicting dates prior to confirmation. | Must | Worked out | New |
| R5 | Cancel an individual reservation occurrence or an entire recurring booking series to release resource slots immediately. | Must | Worked out | New |

## 5. Acceptance criteria

### R1: Detect and reject overlapping desk reservation requests to prevent double bookings.

> Prevent double bookings

- Given Desk A is reserved from 09:00 to 12:00 on 2025-06-02, When another user submits a reservation request for Desk A from 10:00 to 11:00 on 2025-06-02, Then the system rejects the booking with an HTTP 409 Conflict error indicating the overlapping time slot.
- Given Desk A is reserved from 09:00 to 12:00 on 2025-06-02, When a user submits a booking request for Desk A from 12:00 to 14:00 on 2025-06-02, Then the booking is accepted and confirmed without conflict.

### R2: Detect and reject overlapping meeting room reservation requests to prevent double bookings.

> Prevent double bookings

- Given Meeting Room 1 is booked from 14:00 to 15:30 on 2025-06-02, When an employee attempts to book Meeting Room 1 from 15:00 to 16:00 on 2025-06-02, Then the system blocks the reservation and returns an HTTP 409 Conflict error specifying the conflicting meeting slot.

### R3: Support creating recurring reservations on repeating weekly days such as every Monday or Friday over a defined date range.

> Reserve every Monday or Friday

- Given an employee selects Desk B from 09:00 to 17:00, When the employee sets recurrence to every Monday and Friday from 2025-06-02 to 2025-06-30, Then the system generates 9 reservation occurrences matching each Monday and Friday within that date range.
- Given a recurring booking series is generated, When an occurrence falls outside the specified start and end date boundary, Then that date is not scheduled.

### R4: Validate all occurrences of a recurring booking series against existing reservations and report any conflicting dates prior to confirmation.

- Given an employee requests a recurring booking for every Friday across 4 weeks on Desk C, When Friday of week 2 is already booked by another user, Then the system highlights the conflict on week 2 and allows the employee to skip the conflicted date or select an alternate desk.
- Given an employee submits a recurring booking request with 0 conflicts across all requested dates, When the booking is processed, Then all occurrences in the series are confirmed atomically.

### R5: Cancel an individual reservation occurrence or an entire recurring booking series to release resource slots immediately.

- Given an employee has a confirmed booking for Desk A from 09:00 to 12:00 on 2025-06-02, When the employee submits a cancellation request for that booking, Then the booking status updates to 'cancelled' and the time slot 09:00 to 12:00 becomes immediately available for other users to reserve.
- Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences, When the employee cancels the entire recurring series, Then all 8 future occurrences are marked as 'cancelled' and all corresponding slots are freed for new bookings.
- Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences, When the employee cancels only the occurrence on 2025-06-09, Then only that single date is marked 'cancelled' while the remaining 7 occurrences stay confirmed.
- Given an employee attempts to cancel another user's reservation without administrator privileges, When the cancellation request is evaluated, Then the system rejects the request with an HTTP 403 Forbidden error.

## 6. Scope

In:
- Conflict detection engine rejecting overlapping single desk and meeting room reservations.
- Recurring booking generation for weekly recurring patterns such as every Monday or Friday.
- Conflict validation across all occurrences of recurring booking series with detailed overlap reporting.
- Cancellation of individual occurrences or entire recurring booking series to release slots immediately.

Out:
- Interactive SVG floor plan rendering (handled in REQ-1002).
- Calendar visual grid interface for floor seats (handled in REQ-1002).
- Waitlist queue and notification dispatch when booked desks become free (handled in REQ-1004).
- Admin management of floors, rooms, desks, and role permissions (handled in REQ-1005).
- Occupancy and utilization analytics dashboards (handled in REQ-1006).

## 7. Business rules

- Two reservations for the same desk or room cannot overlap in time: if requested start_time < existing end_time and requested end_time > existing start_time on the same resource and date, a conflict must be raised.
- Adjacent bookings that touch at the exact boundary minute (e.g., 09:00-10:00 and 10:00-11:00) do not conflict.
- Recurring bookings must specify at least one day of the week and an end date no further than 90 days from the start date.
- A cancelled reservation releases the resource slot immediately, allowing subsequent booking attempts for that slot to succeed.
- If any occurrence in a recurring series conflicts with an active reservation, the system must report all conflicting occurrences and not silently commit partial unconfirmed states without explicit user consent.
- Employees can only view, edit, or cancel their own reservations; workplace administrators can cancel any reservation.

## 8. Data

- booking_id: system-generated unique identifier (UUID v4) created by the backend upon reservation record insertion
- series_id: system-generated unique identifier (UUID v4) created by the backend grouping recurring occurrences, or null for one-off reservations
- resource_id: user input from request payload selecting the specific desk or room UUID to book
- resource_type: user input from request payload indicating whether the resource is 'desk' or 'room'
- user_id: authenticated session context identifying the employee making the booking
- start_time: user input from request payload providing the ISO-8601 timestamp for the start of the reservation slot
- end_time: user input from request payload providing the ISO-8601 timestamp for the end of the reservation slot, strictly after start_time
- status: system default initialized to 'confirmed' on creation, updated to 'cancelled' upon user cancellation
- recurrence_rule: user input from request payload containing a JSON object with frequency ('weekly'), days_of_week array of integers (e.g., [1, 5] for Monday and Friday), and end_date (ISO-8601 date string up to 90 days out)

## 9. Edge cases

- Zero length or inverted duration: booking where end_time <= start_time is rejected with HTTP 400 Bad Request.
- Simultaneous concurrent booking requests for the exact same resource slot: database transactions with row-level locks ensure exactly 1 booking succeeds and the concurrent request receives an HTTP 409 Conflict.
- Duplicate recurring booking request submitted twice (double-click): idempotent request processing via idempotency key prevents duplicate series creation.
- Recurring series where all occurrences conflict with existing bookings: entire series is rejected with a complete conflict summary.
- Timezone adjustments and day transitions: all timestamps are stored and evaluated for conflict overlap in UTC.
- Unauthorized cancellation attempt: non-admin employee attempting to cancel another user's reservation is rejected with HTTP 403 Forbidden.

## 10. Speed, access and privacy

- Single booking conflict detection and validation response time is under 100 milliseconds for 95% of requests.
- Recurring booking series expansion and conflict validation across up to 90 days (maximum 30 occurrences) completes within 500 milliseconds for 95% of requests.
- 0 double bookings allowed across concurrent reservation submissions for the same resource and overlapping time interval.
- All booking API endpoints enforce server-side authentication verifying bearer tokens before evaluating conflict checks or creating reservations.
- Audit logging captures all reservation creations, modifications, and cancellations with timestamp, user_id, and resource_id retained for 365 days.

## 11. Screens

- **deskflow /bookings/recurring**: Configure recurring booking schedules such as weekly on Monday or Friday and review conflict detection alerts before confirmation with a brand new application design

## 12. What TLE already has

- **R1** New: Project memory confirms TLE has no existing seat or room reservation applications or conflict detection services.
- **R2** New: Project memory confirms TLE has no existing seat or room reservation applications or conflict detection services.
- **R3** New: Project memory confirms TLE has no existing seat or room reservation applications or conflict detection services.
- **R4** New: Project memory confirms TLE has no existing seat or room reservation applications or conflict detection services.
- **R5** New: Project memory confirms TLE has no existing seat or room reservation applications or conflict detection services.

## 13. Projects it touches

- **deskflow**: DeskFlow is a new standalone application implementing validation rules against overlapping slots and generating recurring reservation series.

## 14. The fence

This needs a new table, a new column, a new repository, a new project. DeskFlow is an entirely new application at TLE with no pre-existing reservation tables or repositories; supporting reservation series, slot conflict detection, and individual occurrences requires a new project repository and schema tables. The tech spec says how, and the tech lead decides.

## 15. Assumptions

- Desk and meeting room entities (identifiers, names, floors) are managed within DeskFlow as scoped in REQ-1005.
- Users are authenticated before creating reservations, with user identity resolved from session context.
- Minimum reservation interval is 15 minutes.

## 16. Risks

- Concurrent booking race conditions during peak morning hours could cause lock contention if resource reservation queries lack composite indices on (resource_id, start_time, end_time, status).
- Unbounded recurrence creation could degrade performance; mitigated by enforcing a strict 90-day maximum recurrence horizon.

## 18. Changes asked for on earlier versions

- Rohan Mehta: This is a new project so the design for the app should be new.

## Readiness check

**9 of 10** (8 needed)

| Point | Ready | Why |
|---|---|---|
| Who uses it | Yes | Roles and access permissions for employees and workplace administrators are clearly defined. |
| The goal can be checked | Yes | The goal can be verified through measurable targets of zero double bookings and a 90-day recurring booking window. |
| In and out of scope | Yes | In-scope features and out-of-scope dependencies are explicitly listed and mapped to other requirement IDs. |
| Given / When / Then for every need | Yes | Every functional need from R1 to R5 includes testable Given, When, and Then acceptance criteria. |
| Numbers, not adjectives | Yes | The specification uses exact numerical values for limits, durations, latency targets, and HTTP status codes rather than vague adjectives. |
| Every field has a source | Yes | Every field in the data dictionary has an explicit origin, data type, and generation rule. |
| Edge cases | Yes | Edge cases including race conditions, duration errors, duplicate submissions, and timezone handling are explicitly detailed. |
| Speed, access and privacy | Yes | Quantitative latency targets, concurrency guarantees, authentication requirements, and audit log retention periods are fully specified. |
| Screens that change | No | It lists the recurring booking creation screen but misses the screen or UI component where users view and cancel reservations as required by R5. |
| Clear enough to sign | Yes | The specification is comprehensive, structured, and free of open questions or placeholders, making it clear enough to sign. |
