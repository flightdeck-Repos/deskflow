# Acceptance criteria: Reserve desks and rooms using an interactive floor plan and booking calendar

## R1: Provide an interactive floor plan where employees and workplace managers can select a floor, visually inspect desk statuses, and click on an available desk to reserve it for a designated time window. (must)

- Given an authenticated employee on the floor plan view When they click an available desk and submit a booking duration between 30 minutes and 8 hours Then the desk is reserved and its map indicator updates to booked.
- Given a floor with 0 desks configured When an employee opens the floor plan view Then the system displays an empty state stating 'No desks configured for this floor' without map rendering errors.
- Given two users simultaneously confirm a booking for the exact same desk and time slot When both requests reach the server Then the first transaction succeeds and the second is rejected with a 409 Conflict error.
- Given an unauthenticated user When they attempt to click a desk to book it Then the reservation action is blocked and the user is redirected to the login screen with a 401 Unauthorized status.

## R2: Enable users to view meeting rooms on the interactive floor plan and reserve an available room for a selected date and time range. (must)

- Given an available meeting room on the floor plan When an employee selects the room and submits a valid reservation time slot between 30 minutes and 8 hours Then the room is reserved and confirmed with a unique booking ID.
- Given an employee specifies a booking duration of 10 hours exceeding the 8-hour daily maximum When they attempt to confirm the room reservation Then the system blocks submission with a validation error indicating maximum duration exceeded.
- Given a room with 0 available slots on a given date When an employee selects that room Then all time intervals display as unavailable and booking submission is disabled.
- Given an unauthenticated user When they attempt to book a meeting room Then the request is rejected with a 401 Unauthorized status.

## R3: Provide a booking calendar allowing users to switch dates and time intervals to view real-time reservation schedules for all desks and rooms on a selected floor. (must)

- Given an employee on the booking calendar view When they select a specific date and 1-hour time interval Then the calendar and floor plan display the exact availability status of all desks and rooms for that period.
- Given a date with 0 bookings When an employee views the calendar Then all active desks and rooms display as available for all time slots between 08:00 and 20:00.
- Given an employee rapidly navigates calendar dates 10 times in 2 seconds When all queries resolve Then the UI displays only the final selected date without data race overwrites.
- Given an unauthenticated user When they attempt to access the booking calendar route Then the request is rejected with a 401 Unauthorized status.

## R4: Provide role-managed booking visibility and cancellation allowing employees to manage their own reservations and workplace managers to oversee and cancel any reservation. (must)

- Given an authenticated employee with an upcoming desk reservation When they click cancel on their booking before the start time Then the reservation status changes to cancelled and the desk immediately becomes available on the floor plan.
- Given an authenticated employee viewing another employee's booking When they inspect the booking Then the system displays the status as booked while masking private contact details such as email and phone number.
- Given an authenticated employee viewing another employee's booking When they attempt to trigger a cancellation request Then the system rejects the request with a 403 Forbidden error.
- Given an authenticated workplace manager When they inspect any reservation or trigger an administrative cancellation on any employee's booking Then the system allows the cancellation, logs an audit record with manager ID and timestamp, and releases the space.
- Given a reservation whose end time has passed When an employee or workplace manager views it Then the booking appears under past bookings and the cancel action is disabled.
