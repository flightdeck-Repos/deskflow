# BRD: Notify waitlisted users when a booked desk becomes free

**REQ-1004** · version 2 · asked by Asha Menon · written by the Specs & Architect agent · a draft until the product owner approves it

## 1. Summary

Allow employees to join a first-in, first-out waitlist for reserved office desks on the DeskFlow booking interface and automatically notify the top queued employee when a booking is cancelled, with administrative queue controls and configurable claim windows.

## 2. Problem and goal

Today employees manually check the booking tool repeatedly or coordinate over chat when desks are fully booked; when this works, 100% of freed desks with queued employees trigger an automated notification within 60 seconds of cancellation.

## 3. Who uses it

- Employee (authenticated staff member searching for seating, joining waitlists, and claiming freed desks)
- Workplace Administrator (operations staff managing seat allocations, viewing queues across all desks, configuring hold windows, and removing entries)

## 4. What is needed

| ID | Need | Priority | From | In TLE today |
|---|---|---|---|---|
| R1 | Notify waitlisted users when a booked desk becomes free | Must | The request | New |
| R2 | Allow employees to join the waitlist for a booked desk on the booking screen | Must | Worked out | New |
| R3 | Prevent duplicate waitlist entries and self-booking waitlists | Must | Worked out | New |
| R4 | Provide a time-limited reservation hold window that cascades to the next waitlisted user upon expiration | Must | Worked out | New |
| R5 | Allow employees to view their active waitlist entries and leave a waitlist | Must | Worked out | New |
| R6 | Provide workplace administrators administrative oversight to view all queues and remove entries | Must | The request | New |
| R7 | Allow workplace administrators to configure the waitlist hold duration | Should | Worked out | New |

## 5. Acceptance criteria

### R1: Notify waitlisted users when a booked desk becomes free

> Notify waitlisted users when a booked desk becomes free

- Given desk D1 is fully booked for date 2025-04-01 and employee U1 is first on the waitlist, When the active reservation on D1 is cancelled, Then an availability notification with a direct claim link is dispatched to employee U1 within 60 seconds.

### R2: Allow employees to join the waitlist for a booked desk on the booking screen

- Given desk D1 is booked for date 2025-04-01, When an authenticated employee selects D1 on the booking screen and clicks 'Join Waitlist', Then the employee is added to the waitlist queue for D1 on 2025-04-01 with status 'waiting' in FIFO order.
- Given desk D1 is available for date 2025-04-01, When an employee selects D1, Then the option to join a waitlist is hidden and the direct reservation action is displayed.

### R3: Prevent duplicate waitlist entries and self-booking waitlists

- Given employee U1 is already queued on the waitlist for desk D1 on 2025-04-01, When employee U1 attempts to join the waitlist for D1 on 2025-04-01 again, Then the request is rejected with HTTP 409 Conflict and no duplicate entry is created.
- Given employee U1 holds the confirmed booking for desk D1 on 2025-04-01, When employee U1 attempts to join the waitlist for D1 on 2025-04-01, Then the request is rejected with HTTP 400 Bad Request.

### R4: Provide a time-limited reservation hold window that cascades to the next waitlisted user upon expiration

- Given employee U1 receives an availability notification for desk D1 with a 15-minute hold window, When employee U1 completes the reservation within 15 minutes, Then desk D1 is confirmed for U1 and the waitlist status transitions to 'claimed'.
- Given employee U1 receives an availability notification for desk D1 with a 15-minute hold window, When 15 minutes elapse without U1 claiming the desk, Then U1's hold status transitions to 'expired' and an availability notification is dispatched immediately to the next queued employee U2.

### R5: Allow employees to view their active waitlist entries and leave a waitlist

- Given employee U1 is queued on waitlists for desks D1 and D2, When U1 views the /waitlist screen, Then U1 sees only their own waitlist entries with desk name, date, their anonymized queue position number, and entry status.
- Given employee U1 is on the waitlist for desk D1, When U1 clicks 'Leave Waitlist', Then U1's entry is marked 'cancelled' and U1 is excluded from subsequent notification cascades.

### R6: Provide workplace administrators administrative oversight to view all queues and remove entries

> Role management Employee and admin access

- Given a user has the Workplace Administrator role, When the administrator opens the admin waitlist management view, Then all active and historical waitlist queues across all desks and dates are visible, including employee identities and queue positions.
- Given employee U1 is on the waitlist for desk D1, When a Workplace Administrator removes U1 from the queue, Then U1's entry is marked 'cancelled' by admin with an audit log entry and remaining queued users advance by 1 position.
- Given a standard employee without administrator privileges, When the employee attempts to access admin waitlist endpoints, Then access is denied with HTTP 403 Forbidden.

### R7: Allow workplace administrators to configure the waitlist hold duration

- Given a Workplace Administrator updates the hold window duration from 15 minutes to 30 minutes, When a desk reservation is subsequently cancelled, Then notified waitlisted users receive a 30-minute hold window.
- Given a standard employee, When attempting to modify the waitlist hold configuration, Then the request is rejected with HTTP 403 Forbidden.

## 6. Scope

In:
- Joining desk waitlists directly from the DeskFlow desk booking screen for fully reserved desks
- Automated detection of desk booking cancellations via internal DeskFlow cancellation event listener
- Notification dispatch (email and in-app alert) to the top waitlisted user within 60 seconds of cancellation
- Configurable reservation hold window (default 15 minutes) with sequential cascading to subsequent waitlisted users upon expiration
- Employee view (/waitlist) to track personal active waitlists, queue position, and cancel waitlist requests
- Workplace Administrator view (/admin/waitlists) to inspect all desk queues, remove entries, and configure hold duration

Out:
- Interactive floor plan graphic rendering and seat map editor (covered under REQ-1002 and REQ-1005)
- Recurring booking scheduling and conflict detection engine (covered under REQ-1003)
- Office space utilization and occupancy analytics (covered under REQ-1006)
- SMS or WhatsApp notification dispatch channels
- Financial refunds or payment processing for cancelled reservations

## 7. Business rules

- Waitlist entries are strictly ordered by created_at in first-in, first-out (FIFO) sequence per desk_id and booking_date.
- When an existing desk booking is cancelled, the desk status changes to 'held' and an availability notification is immediately emitted to the first user in the waitlist queue.
- The notified user has an exclusive hold window (default 15 minutes, configurable by admin between 5 and 60 minutes) to claim the desk; during this hold window no other user may reserve the desk.
- If the hold window elapses without a claim, the entry status transitions to 'expired' and the desk hold cascades to the next queued user in FIFO order.
- An employee cannot join the waitlist for a desk they already hold a confirmed reservation for on the same date.
- An employee cannot have more than 1 active waitlist entry for the same desk and date.
- Employees may view only their own waitlist positions; names, contact details, and employee IDs of other waitlisted individuals must be masked.
- Workplace Administrators have full visibility into all desk queues and may cancel waitlist entries or reconfigure hold durations with audit logging.

## 8. Data

- waitlist_id: generated UUID primary key in deskflow database
- desk_id: string UUID referencing the reserved desk in deskflow
- user_id: string UUID referencing the authenticated employee in deskflow
- booking_date: DATE in YYYY-MM-DD format for which the desk reservation is requested
- queue_position: positive integer indicating current FIFO order in the desk queue
- status: string enum holding 'waiting', 'notified', 'claimed', 'expired', or 'cancelled'
- created_at: TIMESTAMP in ISO-8601 recording when the employee joined the waitlist
- notified_at: nullable TIMESTAMP in ISO-8601 recording when availability notification was dispatched
- hold_expires_at: nullable TIMESTAMP in ISO-8601 recording when the reservation claim window expires
- cancelled_by: nullable string UUID recording the user or administrator who cancelled the entry
- hold_duration_minutes: positive integer between 5 and 60 defining the claim window duration in waitlist_settings

## 9. Edge cases

- When a desk booking is cancelled but the waitlist has 0 queued users, no notification is dispatched and the desk returns directly to open status.
- When 200 employees join the waitlist for the same desk and date, FIFO ordering is strictly preserved up to 500 entries per desk without race conditions or dropped positions.
- When a user attempts to join a waitlist twice for the exact same desk and date, the API returns HTTP 409 Conflict with message 'User is already waitlisted for this desk and date'.
- When an unauthenticated person attempts to view or join a waitlist, access is denied with HTTP 401 Unauthorized; when a non-admin employee attempts to access admin queue views or modify hold configuration, access is denied with HTTP 403 Forbidden.
- When a waitlisted employee deletes their account or leaves the company prior to desk cancellation, their entry is marked cancelled and automatically skipped during cascade.
- When a notified user attempts to claim the desk after the hold window has expired, the claim request returns HTTP 410 Gone and prompts the user to join the waitlist again if desired.

## 10. Speed, access and privacy

- Availability notification is dispatched to the waitlisted user within 60 seconds of a desk booking cancellation event.
- API response time for joining, viewing, or cancelling waitlist entries is under 500 milliseconds for 95% of requests under a load of 100 concurrent requests.
- DeskFlow booking and waitlist user interface renders within 2 seconds on a standard 10 Mbps office broadband connection.
- Waitlist records, notification logs, and user identifiers are retained for 30 days after the booking date for auditing and capacity tracking.

## 11. Screens

- **deskflow /bookings**: Allows employees to view desk booking schedules and click 'Join Waitlist' when a desk is booked
- **deskflow /waitlist**: Displays employee's active waitlists, anonymized queue positions, and desk availability alerts with claim buttons
- **deskflow /admin/waitlists**: Allows Workplace Administrators to inspect waitlist queues across all desks and dates, remove entries, and configure hold duration

## 12. What TLE already has

- **R1** New: TLE currently has no office seat or room booking application in its code repository.
- **R2** New: TLE currently has no office seat or room booking application in its code repository.
- **R3** New: TLE currently has no office seat or room booking application in its code repository.
- **R4** New: TLE currently has no office seat or room booking application in its code repository.
- **R5** New: TLE currently has no office seat or room booking application in its code repository.
- **R6** New: TLE currently has no office seat or room booking application in its code repository.
- **R7** New: TLE currently has no office seat or room booking application in its code repository.

## 13. Projects it touches

- **deskflow**: Add waitlist queue management, cancellation event listeners, and email/in-app notification dispatch when a desk is freed.

## 14. The fence

This needs a new table, a new column, a new repository, a new project. DeskFlow is a brand new office seat and room booking application requiring its own project, repository, and database tables (waitlist_entries, waitlist_settings) because TLE currently has no office seat or room booking application. The tech spec says how, and the tech lead decides.

## 15. Assumptions

- DeskFlow core booking and cancellation event emitter is implemented alongside REQ-1002 and REQ-1003.
- User authentication and role tokens ('employee', 'workplace_admin') are provided by DeskFlow user session management.
- Employees have a valid corporate email address configured in their profile for email alert delivery.
- The default hold window duration is 15 minutes unless reconfigured by a Workplace Administrator.

## 16. Risks

- If booking cancellation events fail to publish or are dropped by the event broker, waitlisted users will not be notified and freed desks may sit unoccupied.
- High network latency on email delivery may cause employees to miss their 15-minute claim window; real-time in-app alerts are provided alongside email to mitigate this risk.
- Concurrent claims at the moment a hold expires could create race conditions without row-level locking on desk status updates.

## 18. Changes asked for on earlier versions

- Rohan Mehta: This is a new project so the design for the app should be new.

## Readiness check

**10 of 10** (8 needed)

| Point | Ready | Why |
|---|---|---|
| Who uses it | Yes | Target users and roles are clearly defined with distinct operational responsibilities. |
| The goal can be checked | Yes | The success goal is specific and measurably defined by notification delivery timing and desk cancellation coverage. |
| In and out of scope | Yes | In-scope features and out-of-scope boundaries are explicitly detailed with referenced sibling requirements. |
| Given / When / Then for every need | Yes | Every functional requirement from R1 through R7 includes concrete Given-When-Then acceptance criteria. |
| Numbers, not adjectives | Yes | Concrete numbers, timeouts, queue limits, and HTTP status codes are provided instead of subjective adjectives. |
| Every field has a source | Yes | Every data field is specified with explicit data types, constraints, and originating entity sources. |
| Edge cases | Yes | Critical edge cases including empty queues, scale limits, duplicate attempts, offboarded users, and expired holds are detailed. |
| Speed, access and privacy | Yes | Performance SLAs, rendering speeds, role-based access rules, masking, and retention limits are thoroughly specified. |
| Screens that change | Yes | All three impacted user and administrative screen routes and their functional changes are clearly described. |
| Clear enough to sign | Yes | The specification is unambiguous, testable, and provides all necessary architectural and behavioral details for delivery. |
