import request from 'supertest';
import { createApp } from '../src/app';
import { BookingService } from '../src/services/booking-service';

describe('Booking Creation and Cancellation APIs with Concurrency Locks', () => {
  const floorId = 'a0000000-0000-0000-0000-000000000001';
  const deskId = 'b0000000-0000-0000-0000-000000000001';
  const bookingId = 'c0000000-0000-0000-0000-000000000001';

  let mockPrisma: any;
  let bookingService: BookingService;
  let app: any;

  // Set up mock database state
  let simulatedDbBookings: any[] = [];
  let simulatedAuditLogs: any[] = [];

  const employeeToken = 'valid_token';     // usr_emp_1, role: employee
  const managerToken = 'manager_token';   // usr_manager_1, role: workplace_manager

  beforeEach(() => {
    simulatedDbBookings = [];
    simulatedAuditLogs = [];

    mockPrisma = {
      desk: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (where.id === deskId) {
            return Promise.resolve({
              id: deskId,
              floor_id: floorId,
              code: 'D-101',
              is_active: true
            });
          }
          return Promise.resolve(null);
        })
      },
      meetingRoom: {
        findUnique: jest.fn().mockResolvedValue(null)
      },
      floor: {
        findUnique: jest.fn().mockResolvedValue({ id: floorId, name: 'Floor 1', is_active: true })
      },
      booking: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          return Promise.resolve(
            simulatedDbBookings.filter(b => {
              if (where.resource_id && b.resource_id !== where.resource_id) return false;
              if (where.user_id && b.user_id !== where.user_id) return false;
              if (where.status && b.status !== where.status) return false;
              if (where.AND && Array.isArray(where.AND)) {
                // Check overlapping condition
                for (const cond of where.AND) {
                  if (cond.start_time?.lt && !(b.start_time < cond.start_time.lt)) return false;
                  if (cond.end_time?.gt && !(b.end_time > cond.end_time.gt)) return false;
                }
              }
              return true;
            })
          );
        }),
        findUnique: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedDbBookings.find(b => b.id === where.id);
          return Promise.resolve(found || null);
        }),
        create: jest.fn().mockImplementation(({ data }) => {
          const newRec = {
            id: bookingId,
            ...data,
            created_at: new Date()
          };
          simulatedDbBookings.push(newRec);
          return Promise.resolve(newRec);
        }),
        update: jest.fn().mockImplementation(({ where, data }) => {
          const idx = simulatedDbBookings.findIndex(b => b.id === where.id);
          if (idx !== -1) {
            simulatedDbBookings[idx] = { ...simulatedDbBookings[idx], ...data };
            return Promise.resolve(simulatedDbBookings[idx]);
          }
          return Promise.resolve(null);
        })
      },
      bookingAuditLog: {
        create: jest.fn().mockImplementation(({ data }) => {
          const log = { id: 'audit-log-uuid-1', ...data, created_at: new Date() };
          simulatedAuditLogs.push(log);
          return Promise.resolve(log);
        })
      },
      $transaction: jest.fn().mockImplementation(async (callback) => {
        // Run with concurrency serialization simulation
        return await callback({
          desk: mockPrisma.desk,
          meetingRoom: mockPrisma.meetingRoom,
          booking: mockPrisma.booking,
          bookingAuditLog: mockPrisma.bookingAuditLog,
          $queryRaw: jest.fn().mockResolvedValue([])
        });
      })
    };

    bookingService = new BookingService(mockPrisma);
    app = createApp(undefined, bookingService);
  });

  // Acceptance Criterion 1 & Test 1
  test('Simulate two concurrent POST /api/v1/bookings requests using Promise.all and assert one 201 and one 409.', async () => {
    // Tomorrow's date to guarantee future booking
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

    const payload = {
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      booking_date: bookingDate,
      start_time: '09:00',
      end_time: '11:00'
    };

    // Execute two simultaneous requests using Promise.all
    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${employeeToken}`)
        .send(payload),
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${employeeToken}`)
        .send(payload)
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const successRes = res1.status === 201 ? res1 : res2;
    const conflictRes = res1.status === 409 ? res1 : res2;

    expect(successRes.body.booking_id).toBe(bookingId);
    expect(successRes.body.status).toBe('confirmed');
    expect(conflictRes.body.error).toMatch(/already reserved|overlapping|Conflict/i);
  });

  // Acceptance Criterion 2 & Test 2
  test('Verify non-owner DELETE /api/v1/bookings/:id returns 403 Forbidden.', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

    // Seed existing booking owned by another employee ('usr_colleague_99')
    simulatedDbBookings.push({
      id: bookingId,
      user_id: 'usr_colleague_99',
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '10:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    // Authenticated employee 'usr_emp_1' attempts to delete usr_colleague_99's booking
    const res = await request(app)
      .delete(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Forbidden/i);

    // Verify booking is still confirmed and not modified
    expect(simulatedDbBookings[0].status).toBe('confirmed');
    expect(simulatedAuditLogs.length).toBe(0);
  });

  // Acceptance Criterion 3 & Test 3
  test('Verify workplace manager DELETE /api/v1/bookings/:id creates record in booking_audit_logs.', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

    // Seed existing booking owned by employee
    simulatedDbBookings.push({
      id: bookingId,
      user_id: 'usr_emp_1',
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '10:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    const cancellationReason = 'Office floor deep cleaning scheduled';

    // Workplace manager performs administrative cancellation
    const res = await request(app)
      .delete(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ cancellation_reason: cancellationReason });

    expect(res.status).toBe(200);
    expect(res.body.booking_id).toBe(bookingId);
    expect(res.body.status).toBe('cancelled');
    expect(res.body.cancelled_at).toBeDefined();

    // Verify booking updated in database
    expect(simulatedDbBookings[0].status).toBe('cancelled');
    expect(simulatedDbBookings[0].cancelled_by).toBe('usr_manager_1');
    expect(simulatedDbBookings[0].cancellation_reason).toBe(cancellationReason);

    // Verify audit log entry created in booking_audit_logs
    expect(simulatedAuditLogs.length).toBe(1);
    expect(simulatedAuditLogs[0].booking_id).toBe(bookingId);
    expect(simulatedAuditLogs[0].action).toBe('override');
    expect(simulatedAuditLogs[0].performed_by).toBe('usr_manager_1');
    expect(simulatedAuditLogs[0].performed_by_role).toBe('workplace_manager');
    expect(simulatedAuditLogs[0].reason).toBe(cancellationReason);
  });

  test('Validates operating hours (08:00 - 20:00) and returns 400 when reservation is outside', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

    // Early morning request at 07:00 (before 08:00)
    const resEarly = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_type: 'desk',
        resource_id: deskId,
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '07:30',
        end_time: '09:00'
      });
    expect(resEarly.status).toBe(400);
    expect(resEarly.body.error).toContain('operating hours');

    // Late night request ending at 21:00 (after 20:00)
    const resLate = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_type: 'desk',
        resource_id: deskId,
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '18:00',
        end_time: '21:00'
      });
    expect(resLate.status).toBe(400);
    expect(resLate.body.error).toContain('operating hours');
  });

  test('Validates duration limits (30m to 8h) and returns 422 for violations', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

    // Too short (15 minutes)
    const resShort = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_type: 'desk',
        resource_id: deskId,
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '10:00',
        end_time: '10:15'
      });
    expect(resShort.status).toBe(422);
    expect(resShort.body.error).toContain('between 30 minutes and 8 hours');

    // Too long (9 hours: 09:00 to 18:00)
    const resLong = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_type: 'desk',
        resource_id: deskId,
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '09:00',
        end_time: '18:00'
      });
    expect(resLong.status).toBe(422);
    expect(resLong.body.error).toContain('between 30 minutes and 8 hours');
  });

  test('GET /api/v1/bookings/my returns user reservations with can_cancel flag', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

    simulatedDbBookings.push({
      id: bookingId,
      user_id: 'usr_emp_1',
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      floor: { name: 'Floor 1' },
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '09:00',
      end_time: '11:00',
      status: 'confirmed'
    });

    const res = await request(app)
      .get('/api/v1/bookings/my')
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0].booking_id).toBe(bookingId);
    expect(res.body[0].space_label).toBe('D-101');
    expect(res.body[0].floor_name).toBe('Floor 1');
    expect(res.body[0].can_cancel).toBe(true);
  });

  test('Employee self-service DELETE /api/v1/bookings/:id succeeds for upcoming booking', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

    simulatedDbBookings.push({
      id: bookingId,
      user_id: 'usr_emp_1',
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '14:00',
      end_time: '16:00',
      status: 'confirmed'
    });

    const res = await request(app)
      .delete(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('cancelled');
    expect(simulatedDbBookings[0].status).toBe('cancelled');
    expect(simulatedAuditLogs[0].action).toBe('cancel');
    expect(simulatedAuditLogs[0].performed_by).toBe('usr_emp_1');
  });

  test('Unauthenticated request returns 401 Unauthorized', async () => {
    const resPost = await request(app).post('/api/v1/bookings').send({});
    expect(resPost.status).toBe(401);

    const resGet = await request(app).get('/api/v1/bookings/my');
    expect(resGet.status).toBe(401);

    const resDelete = await request(app).delete(`/api/v1/bookings/${bookingId}`);
    expect(resDelete.status).toBe(401);
  });
});
