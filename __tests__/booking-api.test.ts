import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../src/app';
import { BookingService, detectConflict } from '../src/services/booking-service';

const TEST_SECRET = 'test_deskflow_jwt_secret_key_32bytes_long!';

function createTestSignedJwt(payload: Record<string, any>): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${signature}`;
}

describe('Booking Creation and Conflict Detection Engine', () => {
  const floorId = 'a0000000-0000-0000-0000-000000000001';
  const deskId = 'b0000000-0000-0000-0000-000000000001';
  const roomId = 'd0000000-0000-0000-0000-000000000001';
  const bookingId = 'c0000000-0000-0000-0000-000000000001';

  let mockPrisma: any;
  let bookingService: BookingService;
  let app: any;

  let simulatedDbBookings: any[] = [];
  let simulatedAuditLogs: any[] = [];

  let employeeToken: string;
  let managerToken: string;

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    employeeToken = createTestSignedJwt({
      sub: 'usr_emp_1',
      name: 'Test Employee',
      email: 'employee@example.com',
      role: 'employee',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    managerToken = createTestSignedJwt({
      sub: 'usr_manager_1',
      name: 'Workplace Manager',
      email: 'manager@example.com',
      role: 'workplace_manager',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
  });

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
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (where.id === roomId) {
            return Promise.resolve({
              id: roomId,
              floor_id: floorId,
              name: 'Meeting Room 1',
              capacity: 8,
              is_active: true
            });
          }
          return Promise.resolve(null);
        })
      },
      floor: {
        findUnique: jest.fn().mockResolvedValue({ id: floorId, name: 'Floor 1', is_active: true })
      },
      booking: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          return Promise.resolve(
            simulatedDbBookings.filter((b) => {
              if (where.resource_id && b.resource_id !== where.resource_id) return false;
              if (where.user_id && b.user_id !== where.user_id) return false;
              if (where.status && b.status !== where.status) return false;
              if (where.AND && Array.isArray(where.AND)) {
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
          const found = simulatedDbBookings.find((b) => b.id === where.id);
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
          const idx = simulatedDbBookings.findIndex((b) => b.id === where.id);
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
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn().mockImplementation(async (callback) => {
        return await callback({
          desk: mockPrisma.desk,
          meetingRoom: mockPrisma.meetingRoom,
          booking: mockPrisma.booking,
          bookingAuditLog: mockPrisma.bookingAuditLog,
          $executeRawUnsafe: mockPrisma.$executeRawUnsafe,
          $queryRaw: mockPrisma.$queryRaw
        });
      })
    };

    bookingService = new BookingService(mockPrisma);
    app = createApp(undefined, bookingService);
  });

  test('test_detect_conflict_returns_true_for_overlapping_intervals_and_false_for_adjacent_intervals', () => {
    expect(detectConflict({ startTime: '10:00', endTime: '11:00' }, { startTime: '09:00', endTime: '12:00' })).toBe(true);
    expect(detectConflict({ startTime: '08:30', endTime: '09:30' }, { startTime: '09:00', endTime: '12:00' })).toBe(true);
    expect(detectConflict({ startTime: '11:30', endTime: '12:30' }, { startTime: '09:00', endTime: '12:00' })).toBe(true);
    expect(detectConflict({ startTime: '15:00', endTime: '16:00' }, { startTime: '14:00', endTime: '15:30' })).toBe(true);
    expect(detectConflict({ startTime: '09:00', endTime: '12:00' }, { startTime: '10:00', endTime: '11:00' })).toBe(true);
    expect(detectConflict({ startTime: '09:00', endTime: '12:00' }, { startTime: '09:00', endTime: '12:00' })).toBe(true);

    expect(detectConflict({ startTime: '12:00', endTime: '14:00' }, { startTime: '09:00', endTime: '12:00' })).toBe(false);
    expect(detectConflict({ startTime: '08:00', endTime: '09:00' }, { startTime: '09:00', endTime: '12:00' })).toBe(false);
    expect(detectConflict({ startTime: '13:00', endTime: '14:00' }, { startTime: '09:00', endTime: '12:00' })).toBe(false);
    expect(detectConflict({ startTime: '07:00', endTime: '08:00' }, { startTime: '09:00', endTime: '12:00' })).toBe(false);
  });

  test('Desk A conflict returns HTTP 409 when booking 10:00 to 11:00 overlapping existing 09:00 to 12:00', async () => {
    const bookingDate = '2027-06-02';

    simulatedDbBookings.push({
      id: 'existing-booking-1',
      user_id: 'user_first',
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '09:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskId,
        resource_type: 'desk',
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '10:00',
        end_time: '11:00'
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Conflicting booking exists|overlapping|already reserved/i);
    expect(res.body.conflicting_slot).toBeDefined();
    expect(res.body.conflicting_slot.startTime).toBe('09:00');
    expect(res.body.conflicting_slot.endTime).toBe('12:00');
  });

  test('Desk A booking from 12:00 to 14:00 is confirmed without conflict adjacent to 09:00 to 12:00', async () => {
    const bookingDate = '2027-06-02';

    simulatedDbBookings.push({
      id: 'existing-booking-1',
      user_id: 'user_first',
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '09:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskId,
        resource_type: 'desk',
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '12:00',
        end_time: '14:00'
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('confirmed');
    expect(res.body.start_time).toBe('12:00');
    expect(res.body.end_time).toBe('14:00');
    expect(res.body.resource_id).toBe(deskId);

    expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('pg_advisory_xact_lock'),
      `${deskId}:${bookingDate}`
    );
  });

  test('Meeting Room 1 blocks overlapping reservation 15:00 to 16:00 when booked 14:00 to 15:30 with 409', async () => {
    const bookingDate = '2027-06-02';

    simulatedDbBookings.push({
      id: 'existing-room-booking-1',
      user_id: 'user_meeting_host',
      resource_type: 'room',
      resource_id: roomId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '14:00',
      end_time: '15:30',
      status: 'confirmed'
    });

    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: roomId,
        resource_type: 'room',
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '15:00',
        end_time: '16:00'
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Conflicting booking exists|overlapping|already reserved/i);
    expect(res.body.conflicting_slot).toBeDefined();
    expect(res.body.conflicting_slot.startTime).toBe('14:00');
    expect(res.body.conflicting_slot.endTime).toBe('15:30');
  });

  test('Simulate two concurrent POST /api/v1/bookings requests using Promise.all and assert one 201 and one 409.', async () => {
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

    expect(successRes.body.status).toBe('confirmed');
    expect(conflictRes.body.error).toMatch(/already reserved|overlapping|Conflict/i);
  });

  test('Cancelled reservation releases slot immediately for subsequent bookings', async () => {
    const bookingDate = '2027-06-02';

    simulatedDbBookings.push({
      id: 'existing-cancelled-1',
      user_id: 'user_cancelled',
      resource_type: 'desk',
      resource_id: deskId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '09:00',
      end_time: '12:00',
      status: 'cancelled'
    });

    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskId,
        resource_type: 'desk',
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '09:00',
        end_time: '12:00'
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('confirmed');
  });

  test('Verify non-owner DELETE /api/v1/bookings/:id returns 403 Forbidden.', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const bookingDate = tomorrow.toISOString().slice(0, 10);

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

    const res = await request(app)
      .delete(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Forbidden/i);
    expect(simulatedDbBookings[0].status).toBe('confirmed');
  });

  test('Verify workplace manager DELETE /api/v1/bookings/:id creates record in booking_audit_logs.', async () => {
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
      start_time: '10:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    const cancellationReason = 'Office floor deep cleaning scheduled';

    const res = await request(app)
      .delete(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ cancellation_reason: cancellationReason });

    expect(res.status).toBe(200);
    expect(res.body.booking_id).toBe(bookingId);
    expect(res.body.status).toBe('cancelled');
    expect(res.body.cancelled_at).toBeDefined();

    expect(simulatedDbBookings[0].status).toBe('cancelled');
    expect(simulatedDbBookings[0].cancelled_by).toBe('usr_manager_1');
    expect(simulatedAuditLogs.length).toBe(1);
    expect(simulatedAuditLogs[0].action).toBe('override');
    expect(simulatedAuditLogs[0].performed_by).toBe('usr_manager_1');
  });

  test('Unauthenticated request returns 401 Unauthorized', async () => {
    const resPost = await request(app).post('/api/bookings').send({});
    expect(resPost.status).toBe(401);

    const resGet = await request(app).get('/api/bookings/my-bookings');
    expect(resGet.status).toBe(401);

    const resDelete = await request(app).delete(`/api/bookings/${bookingId}`);
    expect(resDelete.status).toBe(401);
  });
});
