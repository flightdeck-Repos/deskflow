# Acceptance criteria: Prevent double bookings and support recurring bookings

## R1: Detect and reject overlapping desk reservation requests to prevent double bookings. (must)

- Given Desk A is reserved from 09:00 to 12:00 on 2025-06-02, When another user submits a reservation request for Desk A from 10:00 to 11:00 on 2025-06-02, Then the system rejects the booking with an HTTP 409 Conflict error indicating the overlapping time slot.
- Given Desk A is reserved from 09:00 to 12:00 on 2025-06-02, When a user submits a booking request for Desk A from 12:00 to 14:00 on 2025-06-02, Then the booking is accepted and confirmed without conflict.

## R2: Detect and reject overlapping meeting room reservation requests to prevent double bookings. (must)

- Given Meeting Room 1 is booked from 14:00 to 15:30 on 2025-06-02, When an employee attempts to book Meeting Room 1 from 15:00 to 16:00 on 2025-06-02, Then the system blocks the reservation and returns an HTTP 409 Conflict error specifying the conflicting meeting slot.

## R3: Support creating recurring reservations on repeating weekly days such as every Monday or Friday over a defined date range. (must)

- Given an employee selects Desk B from 09:00 to 17:00, When the employee sets recurrence to every Monday and Friday from 2025-06-02 to 2025-06-30, Then the system generates 9 reservation occurrences matching each Monday and Friday within that date range.
- Given a recurring booking series is generated, When an occurrence falls outside the specified start and end date boundary, Then that date is not scheduled.

## R4: Validate all occurrences of a recurring booking series against existing reservations and report any conflicting dates prior to confirmation. (must)

- Given an employee requests a recurring booking for every Friday across 4 weeks on Desk C, When Friday of week 2 is already booked by another user, Then the system highlights the conflict on week 2 and allows the employee to skip the conflicted date or select an alternate desk.
- Given an employee submits a recurring booking request with 0 conflicts across all requested dates, When the booking is processed, Then all occurrences in the series are confirmed atomically.

## R5: Cancel an individual reservation occurrence or an entire recurring booking series to release resource slots immediately. (must)

- Given an employee has a confirmed booking for Desk A from 09:00 to 12:00 on 2025-06-02, When the employee submits a cancellation request for that booking, Then the booking status updates to 'cancelled' and the time slot 09:00 to 12:00 becomes immediately available for other users to reserve.
- Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences, When the employee cancels the entire recurring series, Then all 8 future occurrences are marked as 'cancelled' and all corresponding slots are freed for new bookings.
- Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences, When the employee cancels only the occurrence on 2025-06-09, Then only that single date is marked 'cancelled' while the remaining 7 occurrences stay confirmed.
- Given an employee attempts to cancel another user's reservation without administrator privileges, When the cancellation request is evaluated, Then the system rejects the request with an HTTP 403 Forbidden error.
