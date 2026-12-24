# BRD: Reserve desks and rooms using an interactive floor plan and booking calendar

**REQ-1002** · version 2 · asked by Asha Menon · written by the Specs & Architect agent · a draft until the product owner approves it

## 1. Summary

DeskFlow provides employees and workplace managers with an interactive office floor plan and booking calendar to view real-time desk and meeting room availability and reserve spaces.

## 2. Problem and goal

Today, employees and workplace managers coordinate seating and meeting rooms ad-hoc via chat and spreadsheets with 0 visual availability tracking; when DeskFlow is operational, 100% of employees can visually inspect desk and room availability across floors and complete a reservation in under 60 seconds.

## 3. Who uses it

- Employee
- Workplace Manager

## 4. What is needed

| ID | Need | Priority | From | In TLE today |
|---|---|---|---|---|
| R1 | Provide an interactive floor plan where employees and workplace managers can select a floor, visually inspect desk statuses, and click on an available desk to reserve it for a designated time window. | Must | The request | New |
| R2 | Enable users to view meeting rooms on the interactive floor plan and reserve an available room for a selected date and time range. | Must | The request | New |
| R3 | Provide a booking calendar allowing users to switch dates and time intervals to view real-time reservation schedules for all desks and rooms on a selected floor. | Must | The request | New |
| R4 | Provide role-managed booking visibility and cancellation allowing employees to manage their own reservations and workplace managers to oversee and cancel any reservation. | Must | The request | New |

## 5. Acceptance criteria

### R1: Provide an interactive floor plan where employees and workplace managers can select a floor, visually inspect desk statuses, and click on an available desk to reserve it for a designated time window.

> Click on desks to reserve them

- Given an authenticated employee on the floor plan view When they click an available desk and submit a booking duration between 30 minutes and 8 hours Then the desk is reserved and its map indicator updates to booked.
- Given a floor with 0 desks configured When an employee opens the floor plan view Then the system displays an empty state stating 'No desks configured for this floor' without map rendering errors.
- Given two users simultaneously confirm a booking for the exact same desk and time slot When both requests reach the server Then the first transaction succeeds and the second is rejected with a 409 Conflict error.
- Given an unauthenticated user When they attempt to click a desk to book it Then the reservation action is blocked and the user is redirected to the login screen with a 401 Unauthorized status.

### R2: Enable users to view meeting rooms on the interactive floor plan and reserve an available room for a selected date and time range.

> Reserve desks and rooms using an interactive floor plan and booking calendar

- Given an available meeting room on the floor plan When an employee selects the room and submits a valid reservation time slot between 30 minutes and 8 hours Then the room is reserved and confirmed with a unique booking ID.
- Given an employee specifies a booking duration of 10 hours exceeding the 8-hour daily maximum When they attempt to confirm the room reservation Then the system blocks submission with a validation error indicating maximum duration exceeded.
- Given a room with 0 available slots on a given date When an employee selects that room Then all time intervals display as unavailable and booking submission is disabled.
- Given an unauthenticated user When they attempt to book a meeting room Then the request is rejected with a 401 Unauthorized status.

### R3: Provide a booking calendar allowing users to switch dates and time intervals to view real-time reservation schedules for all desks and rooms on a selected floor.

> View bookings by date and time

- Given an employee on the booking calendar view When they select a specific date and 1-hour time interval Then the calendar and floor plan display the exact availability status of all desks and rooms for that period.
- Given a date with 0 bookings When an employee views the calendar Then all active desks and rooms display as available for all time slots between 08:00 and 20:00.
- Given an employee rapidly navigates calendar dates 10 times in 2 seconds When all queries resolve Then the UI displays only the final selected date without data race overwrites.
- Given an unauthenticated user When they attempt to access the booking calendar route Then the request is rejected with a 401 Unauthorized status.

### R4: Provide role-managed booking visibility and cancellation allowing employees to manage their own reservations and workplace managers to oversee and cancel any reservation.

> Employee and admin access

- Given an authenticated employee with an upcoming desk reservation When they click cancel on their booking before the start time Then the reservation status changes to cancelled and the desk immediately becomes available on the floor plan.
- Given an authenticated employee viewing another employee's booking When they inspect the booking Then the system displays the status as booked while masking private contact details such as email and phone number.
- Given an authenticated employee viewing another employee's booking When they attempt to trigger a cancellation request Then the system rejects the request with a 403 Forbidden error.
- Given an authenticated workplace manager When they inspect any reservation or trigger an administrative cancellation on any employee's booking Then the system allows the cancellation, logs an audit record with manager ID and timestamp, and releases the space.
- Given a reservation whose end time has passed When an employee or workplace manager views it Then the booking appears under past bookings and the cancel action is disabled.

## 6. Scope

In:
- Interactive visual floor plan displaying real-time desk and meeting room availability states (available, reserved, selected)
- Date and time booking calendar selector to view availability across days and hourly time slots
- Desk and meeting room click-to-book workflow with confirmation modal and validation
- My Bookings view for employees to review active, upcoming, and past reservations with self-service cancellation
- Workplace manager floor-wide booking oversight and administrative cancellation capability
- Role-based access control and employee booking privacy data masking
- Server-side transactional conflict prevention for concurrent booking attempts

Out:
- Recurring booking rules (e.g. reserve every Monday or Friday) covered under REQ-1003
- Automated waitlist notifications when a booked desk frees up covered under REQ-1004
- Admin management for configuring desks, rooms, floors, and permissions covered under REQ-1005
- Occupancy and utilization analytics dashboards covered under REQ-1006
- Physical IoT presence sensors, QR code badge readers, and turnstile hardware integrations

## 7. Business rules

- Reservations must specify an active floor_id, resource_type ('desk' or 'room'), resource_id, booking_date, start_time, and end_time.
- Desks and rooms can only be reserved if marked active and unreserved for the requested time slot.
- Reservations can only be made for future time slots within operating hours between 08:00 and 20:00 local time.
- Single continuous reservation duration must be between 30 minutes and 8 hours.
- Double bookings on the same resource for overlapping time slots are strictly prevented via transactional database locks.
- Employees can cancel only their own active or upcoming reservations prior to the scheduled start time.
- Workplace managers can view all reservations across all floors and cancel any reservation for operational or administrative reasons.
- Peer privacy rule: When an employee views another employee's reservation on the floor plan or calendar, personal details (email, phone, employee ID) are masked, exposing only the display name.
- Access control rule: Unauthenticated requests return 401 Unauthorized and unauthorized administrative cancellations by non-managers return 403 Forbidden.

## 8. Data

- floor_id: UUID from selected floor dropdown, identifies the office floor
- resource_type: string enum ('desk', 'room') indicating the space type
- resource_id: UUID from interactive floor plan selection, identifies the specific desk or room
- booking_date: ISO 8601 date string (YYYY-MM-DD) from calendar date selector
- start_time: string formatted as HH:mm between 08:00 and 19:30, start of reservation
- end_time: string formatted as HH:mm between 08:30 and 20:00, end of reservation
- user_id: UUID extracted from authenticated session token, identifies the booker
- user_role: string enum ('employee', 'workplace_manager') from session token
- booking_status: system-generated string enum ('confirmed', 'cancelled')
- cancellation_reason: optional string up to 255 characters entered by a workplace manager during administrative cancellation

## 9. Edge cases

- Floor plan with 0 desks configured displays an empty state message 'No desks configured for this floor' and disables booking interactions without rendering errors.
- Two users attempt to reserve the same desk simultaneously: the first transaction succeeds and the second receives a 409 Conflict error with a message indicating the desk was just taken.
- User attempts to book a desk for 10 hours exceeding the 8-hour maximum: form submission is blocked and server returns a 422 Unprocessable Entity error.
- User attempts to book a time slot in the past: validation blocks submission with a 400 Bad Request error.
- Unauthenticated user attempts to access floor plan or booking endpoints: blocked with 401 Unauthorized.
- Employee attempts to cancel another colleague's booking via API: blocked with 403 Forbidden.
- Workplace manager cancels an active reservation: space immediately updates to available on the floor plan and an audit entry is created.

## 10. Speed, access and privacy

- Floor plan canvas renders up to 500 desks within 1.5 seconds on standard broadband or 4G connection
- Calendar floor availability query across a 24-hour interval responds in under 300 milliseconds
- Booking reservation endpoint responds within 500 milliseconds (p95) under 50 concurrent requests
- Interactive map pan and zoom interactions maintain a frame rate of at least 60 frames per second
- All API endpoints require Bearer token authentication and reject unauthorized requests within 50 milliseconds with 401 Unauthorized

## 11. Screens

- **deskflow /floor-plan**: Interactive floor plan allowing employees and workplace managers to select floors, visually inspect desk and room statuses, and reserve spaces with a brand new custom visual layout
- **deskflow /bookings**: Booking calendar view and personal reservations list to inspect daily and weekly schedules, view reservations, and cancel upcoming bookings with a brand new custom visual layout

## 12. What TLE already has

- **R1** New: No existing desk or meeting room booking application or floor plan tool was found in TLE's systems.
- **R2** New: No existing desk or meeting room booking application or floor plan tool was found in TLE's systems.
- **R3** New: No existing desk or meeting room booking application or floor plan tool was found in TLE's systems.
- **R4** New: No existing desk or meeting room booking application or floor plan tool was found in TLE's systems.

## 13. Projects it touches

- **deskflow**: New web application to host the interactive floor plan, booking calendar, and seat reservation engine.

## 14. The fence

This needs a new table, a new column, a new repository, a new project. DeskFlow is a brand new application for smart office seat and room booking; no desk or room booking tables, routes, or repositories exist in TLE systems. The tech spec says how, and the tech lead decides.

## 15. Assumptions

- Floors, desks, and rooms coordinates are pre-seeded in the database or configured via administrative migrations pending REQ-1005.
- User authentication and role claims (employee vs workplace_manager) are provided by the existing TLE authentication session context.
- Office working hours default to 08:00 to 20:00 Monday through Saturday.
- Floor plan coordinates are represented in normalized vector/SVG coordinates compatible with modern desktop and tablet browsers.
- Employee privacy masking displays only the booker's public display name to colleagues while concealing email, phone, and employee ID.

## 16. Risks

- High concurrency race conditions during morning peak reservation windows if database-level transactional locks are omitted.
- Performance degradation on mobile devices when rendering complex floor plan layouts exceeding 1,000 vector elements.

## 18. Changes asked for on earlier versions

- Rohan Mehta: This is a new project so the design for the app should be new.

## Readiness check

**10 of 10** (8 needed)

| Point | Ready | Why |
|---|---|---|
| Who uses it | Yes | Employee and Workplace Manager roles are clearly identified. |
| The goal can be checked | Yes | The target to inspect availability and book in under 60 seconds is specific and measurable. |
| In and out of scope | Yes | In-scope features and out-of-scope boundaries are explicitly defined with reference IDs. |
| Given / When / Then for every need | Yes | Every requirement R1 through R4 includes comprehensive Given/When/Then acceptance criteria. |
| Numbers, not adjectives | Yes | Clear numerical limits, operating hours, HTTP codes, and durations are provided instead of adjectives. |
| Every field has a source | Yes | All data fields list their types, validation constraints, and capture sources. |
| Edge cases | Yes | Boundary conditions including empty floors, race conditions, past bookings, and unauthorized access are thoroughly covered. |
| Speed, access and privacy | Yes | Specific rendering and API latency thresholds, 60 fps interactions, and privacy masking rules are clearly documented. |
| Screens that change | Yes | The floor plan and booking calendar screens are identified along with route paths and visual layouts. |
| Clear enough to sign | Yes | The requirements, business rules, assumptions, and risks are sufficiently clear for stakeholders to sign off without another meeting. |
