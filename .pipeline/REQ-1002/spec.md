# Tech spec: Reserve desks and rooms using an interactive floor plan and booking calendar

**REQ-1002** · version 2 · for the BRD version 2 · written by the Specs & Architect agent · a draft until the tech lead approves it

## 1. Approach

DeskFlow is built as a brand new web application with a fresh custom design system specifically tailored for spatial workplace management, rather than reusing legacy forms. The frontend provides a brand new visual experience featuring an interactive vector SVG floor plan canvas with pan/zoom controls and an interactive scheduling grid. TLE's existing SSO session authentication and role tokens (employee vs workplace_manager) are reused to authenticate users. The backend API is built with Node.js and TypeScript, using PostgreSQL 15 with transactional row-level locking (SELECT ... FOR UPDATE) to guarantee zero double bookings under concurrent requests, and strict server-side serialization to mask colleague contact details.

## 2. Architecture

### DeskFlow Architecture

#### Parts
- **Client Web Application**: Next.js App Router application hosting `/floor-plan` and `/bookings` routes, responsive SVG floor plan canvas with pan/zoom controls, and calendar schedule components.
- **Backend API Service**: Node.js REST API handlers running within Next.js API route handlers handling validation, RBAC, conflict resolution, and data serialization.
- **Database Layer**: PostgreSQL 15 database storing floors, desks, meeting rooms, bookings, and audit logs with transactional locking.
- **Audit Logger**: Append-only log recording all booking creations, cancellations, and administrative overrides.

#### Stack
- Frontend: React 18, Next.js 14, Tailwind CSS, SVG Interactive Map engine
- Backend: Node.js, TypeScript, Next.js Route Handlers, Zod validation
- Database & ORM: PostgreSQL 15, Prisma ORM
- Testing: Jest, Supertest, React Testing Library, Playwright E2E

#### Folder Structure
```
apps/deskflow/
├── src/
│ ├── app/
│ │ ├── (dashboard)/
│ │ │ ├── floor-plan/page.tsx
│ │ │ └── bookings/page.tsx
│ │ ├── api/v1/
│ │ │ ├── floors/
│ │ │ │ ├── route.ts
│ │ │ │ └── [id]/
│ │ │ │ ├── layout/route.ts
│ │ │ │ └── availability/route.ts
│ │ │ └── bookings/
│ │ │ ├── route.ts
│ │ │ ├── my/route.ts
│ │ │ └── [id]/route.ts
│ ├── components/
│ │ ├── floor-plan/
│ │ │ ├── FloorCanvas.tsx
│ │ │ ├── DeskNode.tsx
│ │ │ ├── RoomNode.tsx
│ │ │ └── BookingModal.tsx
│ │ └── calendar/
│ │ ├── DatePickerBar.tsx
│ │ ├── ScheduleGrid.tsx
│ │ └── BookingCard.tsx
│ ├── lib/
│ │ ├── auth/rbac.ts
│ │ ├── db/prisma.ts
│ │ └── validators/booking.ts
```

#### Environments
- **dev**: Local development with PostgreSQL container, mock TLE session authentication, seed fixtures for 3 floors.
- **uat**: Staging environment deployed on AWS ECS connected to staging PostgreSQL RDS and staging SSO.
- **prod**: Production environment deployed on multi-AZ AWS ECS connected to Aurora PostgreSQL multi-AZ cluster with read replicas.

## 3. ui/

| Screen | Change | States |
|---|---|---|
| deskflow /floor-plan | New screen with a fresh custom layout featuring a top floor-selector dropdown, date/time interval bar, interactive SVG floor plan canvas with pan and pinch-to-zoom controls, real-time desk and meeting room color status indicators (green: available, red: occupied, blue: selected), space inspection flyout panel, and booking confirmation modal. | empty: displays 'No desks configured for this floor' with disabled reservation controls; error: displays retry alert banner with refresh action on network or rendering failure; loading: displays pulsing canvas skeleton and loading spinner; phone: responsive pan and zoom canvas with swipeable bottom sheet drawer displaying space details and booking action |
| deskflow /bookings | New screen with a fresh custom layout providing a timeline calendar schedule view across hourly intervals (08:00 to 20:00), a 'My Bookings' tab showing active, upcoming, and past reservations with self-service cancellation, and a workplace manager administrative overview panel allowing administrative cancellations. | empty: displays 'No bookings scheduled' for selected date or filter; error: displays error toast notification when reservation list fails to load; loading: displays shimmer calendar grid and skeleton cards; phone: tabbed toggle between daily time slot list and vertically stacked booking cards with confirmation modal on cancellation |

## 4. api/

### `GET /api/v1/floors`

Retrieves the list of active office floors and their metadata for floor switching.

- **Who:** Authenticated employees and workplace managers, verified via Bearer JWT session middleware.
- **Input:** None (optional query parameter: building_id UUID).
- **Output:** 200 OK with JSON array: [{"id": "UUID", "name": "string", "floor_number": 1, "building_name": "string", "desk_count": 50, "room_count": 4}].
- **Errors:** 401 Unauthorized: Session token missing or invalid; 500 Internal Server Error: Database connectivity failure.

### `GET /api/v1/floors/:id/layout`

Retrieves the vector layout coordinates, desk boundaries, and meeting room geometries for rendering the floor plan.

- **Who:** Authenticated employees and workplace managers, verified via Bearer JWT session middleware.
- **Input:** Path parameter: id (UUID).
- **Output:** 200 OK with JSON: {"floor_id": "UUID", "dimensions": {"width": 1200, "height": 800}, "desks": [{"id": "UUID", "code": "D-101", "x": 120, "y": 150, "width": 40, "height": 40}], "rooms": [{"id": "UUID", "name": "Conference A", "capacity": 8, "x": 300, "y": 200, "width": 160, "height": 120}]}.
- **Errors:** 401 Unauthorized; 404 Not Found: Floor does not exist; 500 Internal Server Error.

### `GET /api/v1/floors/:id/availability`

Returns real-time availability statuses for all desks and rooms on a floor for a given date and time range, masking peer PII.

- **Who:** Authenticated employees and workplace managers, verified via Bearer JWT session middleware.
- **Input:** Path parameter: id (UUID); Query parameters: date (YYYY-MM-DD), start_time (HH:mm), end_time (HH:mm).
- **Output:** 200 OK with JSON: {"floor_id": "UUID", "date": "2026-03-30", "start_time": "09:00", "end_time": "17:00", "spaces": [{"resource_id": "UUID", "resource_type": "desk", "status": "booked", "booker_display_name": "Colleague"}, {"resource_id": "UUID", "resource_type": "room", "status": "available", "booker_display_name": null}]}.
- **Errors:** 400 Bad Request: Missing or invalid date/time format; 401 Unauthorized; 404 Not Found: Floor not found.

### `POST /api/v1/bookings`

Creates a new desk or meeting room reservation within operating hours (08:00 to 20:00) with transactional conflict prevention.

- **Who:** Authenticated employees and workplace managers, verified via Bearer JWT session middleware.
- **Input:** JSON body: {"resource_type": "desk" | "room", "resource_id": "UUID", "floor_id": "UUID", "booking_date": "YYYY-MM-DD", "start_time": "HH:mm", "end_time": "HH:mm"}.
- **Output:** 201 Created with JSON: {"booking_id": "UUID", "resource_id": "UUID", "resource_type": "desk", "booking_date": "2026-03-30", "start_time": "09:00", "end_time": "17:00", "status": "confirmed", "created_at": "ISO-8601"}.
- **Errors:** 400 Bad Request: Past date/time or outside operating hours 08:00-20:00; 401 Unauthorized; 409 Conflict: Space already reserved for overlapping time slot; 422 Unprocessable Entity: Duration outside 30 minutes to 8 hours limit.

### `GET /api/v1/bookings/my`

Lists all active, upcoming, and past reservations owned by the authenticated employee.

- **Who:** Authenticated employees, returning only records matching user_id extracted from session token.
- **Input:** Optional query parameter: status (active | upcoming | past).
- **Output:** 200 OK with JSON array: [{"booking_id": "UUID", "resource_type": "desk", "space_label": "D-101", "floor_name": "Floor 3", "booking_date": "2026-03-30", "start_time": "09:00", "end_time": "17:00", "status": "confirmed", "can_cancel": true}].
- **Errors:** 401 Unauthorized: Invalid or missing authentication.

### `DELETE /api/v1/bookings/:id`

Cancels a reservation: employees can cancel their own upcoming bookings before start time; workplace managers can cancel any booking.

- **Who:** Authenticated employees for self-owned upcoming bookings; workplace managers for any booking; verified via server-side RBAC middleware.
- **Input:** Path parameter: id (UUID); Optional JSON body for workplace managers: {"cancellation_reason": "string up to 255 characters"}.
- **Output:** 200 OK with JSON: {"booking_id": "UUID", "status": "cancelled", "cancelled_at": "ISO-8601"}.
- **Errors:** 400 Bad Request: Booking already completed or cancelled; 401 Unauthorized; 403 Forbidden: Employee attempting to cancel another user's booking; 404 Not Found: Booking does not exist.

## 5. Data

| Table | Use | Change | Undo |
|---|---|---|---|
| floors | Read: id, building_name, floor_number, name, layout_svg_url, is_active, created_at. Written: new records on admin configuration. | New table | DROP TABLE floors CASCADE; |
| desks | Read: id, floor_id, code, x_pos, y_pos, width, height, is_active, created_at. Written: on floor space provisioning. | New table | DROP TABLE desks CASCADE; |
| meeting_rooms | Read: id, floor_id, name, capacity, x_pos, y_pos, width, height, is_active, created_at. Written: on room provisioning. | New table | DROP TABLE meeting_rooms CASCADE; |
| bookings | Read: id, user_id, resource_type, resource_id, floor_id, booking_date, start_time, end_time, status, cancellation_reason, cancelled_by, cancelled_at, created_at. Written: new reservations and cancellation status updates. | New table | DROP TABLE bookings CASCADE; |
| booking_audit_logs | Read: id, booking_id, action, performed_by, performed_by_role, reason, created_at. Written: append-only on booking creation, cancellation, and manager override. | New table | DROP TABLE booking_audit_logs CASCADE; |

## 6. Decisions

| Decision | Choice | Why |
|---|---|---|
| Concurrency conflict handling on simultaneous booking attempts | PostgreSQL transaction row-level locking (SELECT ... FOR UPDATE) and composite overlap checks on (resource_id, booking_date, time_slot) where status = 'confirmed'. | Eliminates race conditions when multiple users click reserve on the same desk within milliseconds, strictly returning 409 Conflict to losing transactions without corrupting data. |
| Interactive floor plan rendering engine | Vector SVG canvas rendered with React and pan/zoom transform matrix styling with custom visual elements. | SVGs provide resolution-independent vector scaling, native DOM event handling for click/tap hitboxes on desks and rooms, and sub-1.5s render performance for up to 500 desks. |
| Employee contact privacy protection (DPDP compliance) | Server-side response serialization masking email, phone, and employee ID on public floor plan and calendar availability endpoints. | Guarantees zero client-side leakage of personal identifiable information to peer employees, showing only the public display name as required by Section 7. |

## 7. Security

- All API endpoints require Bearer JWT session authentication; unauthenticated requests are rejected within 50ms with 401 Unauthorized.
- Strict server-side RBAC ensures standard employees can only view their own detailed bookings and cancel their own upcoming reservations; unauthorized cancellations return 403 Forbidden.
- Colleague contact details (email, phone, employee ID) are masked server-side during availability queries, returning only public display names to adhere to DPDP privacy mandates.
- Input validation schemas enforce duration caps (30 minutes to 8 hours), operating hours (08:00 to 20:00), and sanitize cancellation reasons against XSS.
- All database operations use parameterized queries through Prisma ORM to prevent SQL injection.

## 8. TLE’s standards

| Standard | How it is met |
|---|---|
| SEC-a | No secrets, API tokens, or DB credentials exist on the client; session tokens are transported in secure HttpOnly SameSite headers or validated Bearer tokens. |
| SEC-b | Every booking record cancellation and fetch operation validates the caller's session user ID and role claims server-side before execution. |
| SEC-c | Mitigates Broken Object Level Authorization (BOLA/A01) on /api/v1/bookings/:id by strictly checking user ownership or workplace_manager role, and prevents SQL injection via parameterized queries. |
| DB-a | All queries for floor layout, availability, and bookings are executed via parameterized queries through Prisma/PostgreSQL drivers. |
| DB-b | PostgreSQL database instances reside in private subnets with no public IP and are accessible exclusively via internal application microservice VPC connections. |
| DB-c | Database schema conforms to Third Normal Form (3NF) separating floors, desks, rooms, bookings, and audit records with atomic attributes and zero transitive functional dependencies. |
| DB-d | Foreign keys enforce referential integrity between desks/rooms and floors, and bookings and their referenced spaces. |
| DB-e | Indexes created for idx_bookings_resource_date (resource_id, booking_date, status) to optimize availability lookups and idx_bookings_user_date (user_id, booking_date) for user reservation queries. |
| DB-f | Application connects to PostgreSQL using a dedicated least-privilege service user restricted to DML on public schema tables without SUPERUSER or DDL rights in production. |
| VAL-a | Four validation layers: client UI validation, API payload Zod schema validation, service domain business logic validation, and database constraints. |
| VAL-b | All API request schemas use strict Zod parsing to reject any unexpected or unknown payload fields with 400 Bad Request. |
| VAL-c | Hard query window limits of 30 days maximum for calendar searches, pagination limit of 50 records, and 255 character limit on cancellation reasons. |

24 of the 62 standards were not checked: their wording is not in FlightDeck.

## 9. Stories

### S1: Create database schema and migrations for floors, desks, rooms, and bookings

Define Prisma schema and PostgreSQL migrations for floors, desks, meeting_rooms, bookings, and booking_audit_logs tables with foreign keys, indexes, and concurrency constraints.

- **Covers:** R1, R2, R3, R4
- **Waits for:** nothing
- **Size:** medium

- Given a clean database environment When migrations execute Then tables floors, desks, meeting_rooms, bookings, and booking_audit_logs are created with foreign keys and indexes.
- Given an attempt to insert two overlapping confirmed bookings for the exact same resource When executed concurrently Then the database constraint or transaction lock rejects the duplicate.

### S2: Build floor plan layout and availability API endpoints with PII masking

Implement GET /api/v1/floors, GET /api/v1/floors/:id/layout, and GET /api/v1/floors/:id/availability returning active floors, vector coordinates, and time-slot availability with server-side masking of employee contact info.

- **Covers:** R1, R2, R3
- **Waits for:** S1
- **Size:** medium

- Given an authenticated user requesting GET /api/v1/floors/:id/availability When a desk is booked by another colleague Then the response displays status 'booked' and colleague display name but omits email and phone.
- Given an unauthenticated request to floor endpoints When executed Then the endpoint returns 401 Unauthorized.

### S3: Build booking creation and cancellation APIs with concurrency locks

Implement POST /api/v1/bookings, GET /api/v1/bookings/my, and DELETE /api/v1/bookings/:id with duration validation (30m-8h), operating hours checks (08:00-20:00), row-level locks, and role-based cancellation authorization.

- **Covers:** R1, R2, R4
- **Waits for:** S1
- **Size:** medium

- Given two simultaneous POST /api/v1/bookings requests for the exact same desk and slot When both execute Then the first succeeds with 201 Created and the second fails with 409 Conflict.
- Given an authenticated employee attempting DELETE /api/v1/bookings/:id on another employee's booking When executed Then the server returns 403 Forbidden.
- Given a workplace manager executing DELETE /api/v1/bookings/:id with a reason When executed Then the booking is cancelled, audit log recorded, and 200 OK returned.

### S4: Build interactive vector floor plan UI with booking modal

Develop the new /floor-plan screen featuring interactive SVG floor plan canvas, pan/zoom controls, desk and meeting room click targets, real-time availability coloring, and reservation confirmation modal.

- **Covers:** R1, R2
- **Waits for:** S2, S3
- **Size:** large

- Given an employee on /floor-plan When they click an available desk and submit valid duration Then reservation is confirmed and map marker turns red.
- Given a floor with 0 desks When loaded Then empty state 'No desks configured for this floor' is displayed.
- Given mobile screen viewport When viewed Then floor plan supports touch pan and pinch-to-zoom with bottom sheet space details.

### S5: Build booking calendar view and cancellation management UI

Develop the new /bookings screen providing hourly schedule grid (08:00 to 20:00), date picker selector, 'My Bookings' tab with self-service cancellation, and workplace manager administrative reservation management view.

- **Covers:** R3, R4
- **Waits for:** S2, S3
- **Size:** medium

- Given an employee on /bookings When selecting a date and time slot Then calendar displays real-time space availability matrix.
- Given an employee with an upcoming booking When clicking cancel Then a confirmation prompt appears and upon confirmation the booking is cancelled.
- Given rapid date switches in calendar When executed Then only data for the final selected date renders without race condition glitches.

## 10. Unit tests to write first

**S1**

- Run Prisma migration up and verify table schemas and indexes in PostgreSQL test container.
- Execute concurrent INSERT transactions on bookings to verify exclusion lock blocks overlapping intervals.

**S2**

- Supertest GET /api/v1/floors/:id/availability returns 200 with masked booker details.
- Supertest unauthenticated request returns 401 Unauthorized.

**S3**

- Simulate two concurrent POST /api/v1/bookings requests using Promise.all and assert one 201 and one 409.
- Verify non-owner DELETE /api/v1/bookings/:id returns 403 Forbidden.
- Verify workplace manager DELETE /api/v1/bookings/:id creates record in booking_audit_logs.

**S4**

- Render FloorCanvas component and assert SVG desk elements render according to coordinate props.
- Simulate desk click and verify BookingModal opens with correct space label.

**S5**

- Render ScheduleGrid component and assert hourly slots between 08:00 and 20:00 render accurately.
- Test cancel button click fires DELETE /api/v1/bookings/:id and removes card from upcoming list.

## 11. Risks

- floors, desks, meeting_rooms, bookings, and booking_audit_logs are brand new database tables not present in TLE's existing schema, requiring initial migration runs before service launch.
- High concurrency race condition risk during morning peak booking windows if database transaction locks are misconfigured, mitigated by row-level locking (SELECT ... FOR UPDATE) and composite exclusion constraints.
- Rendering performance risk on low-end mobile devices when displaying complex SVG floor plans with over 500 elements, mitigated by hardware-accelerated CSS transforms and viewport-based element culling.
