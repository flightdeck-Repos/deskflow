## S1: Create database schema and migrations for floors, desks, rooms, and bookings

- Run Prisma migration up and verify table schemas and indexes in PostgreSQL test container.
- Execute concurrent INSERT transactions on bookings to verify exclusion lock blocks overlapping intervals.

## S2: Build floor plan layout and availability API endpoints with PII masking

- Supertest GET /api/v1/floors/:id/availability returns 200 with masked booker details.
- Supertest unauthenticated request returns 401 Unauthorized.

## S3: Build booking creation and cancellation APIs with concurrency locks

- Simulate two concurrent POST /api/v1/bookings requests using Promise.all and assert one 201 and one 409.
- Verify non-owner DELETE /api/v1/bookings/:id returns 403 Forbidden.
- Verify workplace manager DELETE /api/v1/bookings/:id creates record in booking_audit_logs.

## S4: Build interactive vector floor plan UI with booking modal

- Render FloorCanvas component and assert SVG desk elements render according to coordinate props.
- Simulate desk click and verify BookingModal opens with correct space label.

## S5: Build booking calendar view and cancellation management UI

- Render ScheduleGrid component and assert hourly slots between 08:00 and 20:00 render accurately.
- Test cancel button click fires DELETE /api/v1/bookings/:id and removes card from upcoming list.
