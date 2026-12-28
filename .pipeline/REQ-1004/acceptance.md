# Acceptance criteria: Notify waitlisted users when a booked desk becomes free

## R1: Notify waitlisted users when a booked desk becomes free (must)

- Given desk D1 is fully booked for date 2025-04-01 and employee U1 is first on the waitlist, When the active reservation on D1 is cancelled, Then an availability notification with a direct claim link is dispatched to employee U1 within 60 seconds.

## R2: Allow employees to join the waitlist for a booked desk on the booking screen (must)

- Given desk D1 is booked for date 2025-04-01, When an authenticated employee selects D1 on the booking screen and clicks 'Join Waitlist', Then the employee is added to the waitlist queue for D1 on 2025-04-01 with status 'waiting' in FIFO order.
- Given desk D1 is available for date 2025-04-01, When an employee selects D1, Then the option to join a waitlist is hidden and the direct reservation action is displayed.

## R3: Prevent duplicate waitlist entries and self-booking waitlists (must)

- Given employee U1 is already queued on the waitlist for desk D1 on 2025-04-01, When employee U1 attempts to join the waitlist for D1 on 2025-04-01 again, Then the request is rejected with HTTP 409 Conflict and no duplicate entry is created.
- Given employee U1 holds the confirmed booking for desk D1 on 2025-04-01, When employee U1 attempts to join the waitlist for D1 on 2025-04-01, Then the request is rejected with HTTP 400 Bad Request.

## R4: Provide a time-limited reservation hold window that cascades to the next waitlisted user upon expiration (must)

- Given employee U1 receives an availability notification for desk D1 with a 15-minute hold window, When employee U1 completes the reservation within 15 minutes, Then desk D1 is confirmed for U1 and the waitlist status transitions to 'claimed'.
- Given employee U1 receives an availability notification for desk D1 with a 15-minute hold window, When 15 minutes elapse without U1 claiming the desk, Then U1's hold status transitions to 'expired' and an availability notification is dispatched immediately to the next queued employee U2.

## R5: Allow employees to view their active waitlist entries and leave a waitlist (must)

- Given employee U1 is queued on waitlists for desks D1 and D2, When U1 views the /waitlist screen, Then U1 sees only their own waitlist entries with desk name, date, their anonymized queue position number, and entry status.
- Given employee U1 is on the waitlist for desk D1, When U1 clicks 'Leave Waitlist', Then U1's entry is marked 'cancelled' and U1 is excluded from subsequent notification cascades.

## R6: Provide workplace administrators administrative oversight to view all queues and remove entries (must)

- Given a user has the Workplace Administrator role, When the administrator opens the admin waitlist management view, Then all active and historical waitlist queues across all desks and dates are visible, including employee identities and queue positions.
- Given employee U1 is on the waitlist for desk D1, When a Workplace Administrator removes U1 from the queue, Then U1's entry is marked 'cancelled' by admin with an audit log entry and remaining queued users advance by 1 position.
- Given a standard employee without administrator privileges, When the employee attempts to access admin waitlist endpoints, Then access is denied with HTTP 403 Forbidden.

## R7: Allow workplace administrators to configure the waitlist hold duration (should)

- Given a Workplace Administrator updates the hold window duration from 15 minutes to 30 minutes, When a desk reservation is subsequently cancelled, Then notified waitlisted users receive a 30-minute hold window.
- Given a standard employee, When attempting to modify the waitlist hold configuration, Then the request is rejected with HTTP 403 Forbidden.
