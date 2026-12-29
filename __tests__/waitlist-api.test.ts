import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../src/app';
import { WaitlistService } from '../src/services/waitlist-service';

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

describe('Waitlist Enqueue and Personal Management Endpoints', () => {
  const deskId = 'b0000000-0000-0000-0000-000000000001';
  const otherDeskId = 'b0000000-0000-0000-0000-000000000002';
  const floorId = 'a0000000-0000-0000-0000-000000000001';

  let mockPrisma: any;
  let waitlistServiceInstance: WaitlistService;
  let app: any;

  let simulatedWaitlistEntries: any[] = [];
  let simulatedBookings: any[] = [];

  let employeeToken1: string;
  let employeeToken2: string;
  let managerToken: string;

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    employeeToken1 = createTestSignedJwt({
      sub: 'usr_emp_1',
      name: 'Employee One',
      email: 'emp1@example.com',
      role: 'employee',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    employeeToken2 = createTestSignedJwt({
      sub: 'usr_emp_2',
      name: 'Employee Two',
      email: 'emp2@example.com',
      role: 'employee',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    managerToken = createTestSignedJwt({
      sub: 'usr_manager_1',
      name: 'Manager One',
      email: 'mgr@example.com',
      role: 'workplace_manager',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
  });

  beforeEach(() => {
    simulatedWaitlistEntries = [];
    simulatedBookings = [];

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
          if (where.id === otherDeskId) {
            return Promise.resolve({
              id: otherDeskId,
              floor_id: floorId,
              code: 'D-102',
              is_active: true
            });
          }
          return Promise.resolve(null);
        })
      },
      booking: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedBookings.find((b) => {
            if (where.user_id && b.user_id !== where.user_id) return false;
            if (where.resource_id && b.resource_id !== where.resource_id) return false;
            if (where.status && b.status !== where.status) return false;
            if (where.booking_date) {
              const bDateStr = b.booking_date instanceof Date ? b.booking_date.toISOString().slice(0, 10) : String(b.booking_date).slice(0, 10);
              const targetDateStr = where.booking_date instanceof Date ? where.booking_date.toISOString().slice(0, 10) : String(where.booking_date).slice(0, 10);
              if (bDateStr !== targetDateStr) return false;
            }
            return true;
          });
          return Promise.resolve(found || null);
        })
      },
      waitlistEntry: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedWaitlistEntries.find((w) => {
            if (where.desk_id && w.desk_id !== where.desk_id) return false;
            if (where.user_id && w.user_id !== where.user_id) return false;
            if (where.booking_date) {
              const wDateStr = w.booking_date instanceof Date ? w.booking_date.toISOString().slice(0, 10) : String(w.booking_date).slice(0, 10);
              const targetDateStr = where.booking_date instanceof Date ? where.booking_date.toISOString().slice(0, 10) : String(where.booking_date).slice(0, 10);
              if (wDateStr !== targetDateStr) return false;
            }
            if (where.status) {
              if (where.status.in && !where.status.in.includes(w.status)) return false;
              if (typeof where.status === 'string' && w.status !== where.status) return false;
            }
            return true;
          });
          return Promise.resolve(found || null);
        }),
        findUnique: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedWaitlistEntries.find((w) => w.id === where.id);
          return Promise.resolve(found || null);
        }),
        findMany: jest.fn().mockImplementation(({ where, take, skip }) => {
          let list = simulatedWaitlistEntries.filter((w) => {
            if (where.user_id && w.user_id !== where.user_id) return false;
            if (where.status) {
              if (where.status.in && !where.status.in.includes(w.status)) return false;
              if (typeof where.status === 'string' && w.status !== where.status) return false;
            }
            return true;
          });
          if (typeof skip === 'number') list = list.slice(skip);
          if (typeof take === 'number') list = list.slice(0, take);
          // Attach desk relation
          return Promise.resolve(
            list.map((item) => ({
              ...item,
              desk: { code: item.desk_id === deskId ? 'D-101' : 'D-102' }
            }))
          );
        }),
        count: jest.fn().mockImplementation(({ where }) => {
          const count = simulatedWaitlistEntries.filter((w) => {
            if (where.desk_id && w.desk_id !== where.desk_id) return false;
            if (where.user_id && w.user_id !== where.user_id) return false;
            if (where.booking_date) {
              const wDateStr = w.booking_date instanceof Date ? w.booking_date.toISOString().slice(0, 10) : String(w.booking_date).slice(0, 10);
              const targetDateStr = where.booking_date instanceof Date ? where.booking_date.toISOString().slice(0, 10) : String(where.booking_date).slice(0, 10);
              if (wDateStr !== targetDateStr) return false;
            }
            if (where.status) {
              if (where.status.in && !where.status.in.includes(w.status)) return false;
              if (typeof where.status === 'string' && w.status !== where.status) return false;
            }
            if (where.created_at?.lt) {
              if (!(w.created_at < where.created_at.lt)) return false;
            }
            if (where.OR) {
              const matched = where.OR.some((orCond: any) => {
                if (orCond.created_at?.lt) {
                  return w.created_at < orCond.created_at.lt;
                }
                if (orCond.AND) {
                  const matchesCreated = orCond.AND.some((c: any) => c.created_at && w.created_at.getTime() === c.created_at.getTime());
                  const matchesId = orCond.AND.some((c: any) => c.id?.lte && w.id <= c.id.lte);
                  return matchesCreated && matchesId;
                }
                return false;
              });
              if (!matched) return false;
            }
            return true;
          }).length;
          return Promise.resolve(count);
        }),
        create: jest.fn().mockImplementation(({ data }) => {
          const newEntry = {
            id: `w-entry-${simulatedWaitlistEntries.length + 1}`,
            ...data,
            created_at: new Date(Date.now() + simulatedWaitlistEntries.length * 1000),
            updated_at: new Date()
          };
          simulatedWaitlistEntries.push(newEntry);
          return Promise.resolve(newEntry);
        }),
        update: jest.fn().mockImplementation(({ where, data }) => {
          const idx = simulatedWaitlistEntries.findIndex((w) => w.id === where.id);
          if (idx !== -1) {
            simulatedWaitlistEntries[idx] = {
              ...simulatedWaitlistEntries[idx],
              ...data,
              updated_at: new Date()
            };
            return Promise.resolve(simulatedWaitlistEntries[idx]);
          }
          return Promise.resolve(null);
        })
      },
      $transaction: jest.fn().mockImplementation(async (callback) => {
        return await callback(mockPrisma);
      })
    };

    waitlistServiceInstance = new WaitlistService(mockPrisma);
    app = createApp(undefined, undefined, waitlistServiceInstance);
  });

  // Acceptance Criterion 1: Given a booked desk, When an authenticated user calls POST /api/v1/waitlists, Then an entry is created with status 'waiting' and accurate FIFO position.
  test('test_enqueue_waitlist_success_and_fifo_position', async () => {
    const bookingDate = '2025-04-01';

    // First user enqueues
    const res1 = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({
        desk_id: deskId,
        booking_date: bookingDate
      });

    expect(res1.status).toBe(201);
    expect(res1.body.status).toBe('waiting');
    expect(res1.body.desk_id).toBe(deskId);
    expect(res1.body.booking_date).toBe(bookingDate);
    expect(res1.body.queue_position).toBe(1);

    // Second user enqueues for the same desk and date
    const res2 = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken2}`)
      .send({
        desk_id: deskId,
        booking_date: bookingDate
      });

    expect(res2.status).toBe(201);
    expect(res2.body.status).toBe('waiting');
    expect(res2.body.desk_id).toBe(deskId);
    expect(res2.body.booking_date).toBe(bookingDate);
    expect(res2.body.queue_position).toBe(2);
  });

  // Acceptance Criterion 2: Given a user already on the waitlist for D1 on 2025-04-01, When calling POST /api/v1/waitlists again, Then HTTP 409 Conflict is returned.
  test('test_enqueue_waitlist_rejects_duplicates_with_409', async () => {
    const bookingDate = '2025-04-01';

    // First call succeeds
    const res1 = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({
        desk_id: deskId,
        booking_date: bookingDate
      });
    expect(res1.status).toBe(201);

    // Second call for same user, desk, date returns 409 Conflict
    const res2 = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({
        desk_id: deskId,
        booking_date: bookingDate
      });

    expect(res2.status).toBe(409);
    expect(res2.body.error).toMatch(/already waitlisted/i);
  });

  // Acceptance Criterion 3: Given a user holding a confirmed reservation for D1 on 2025-04-01, When calling POST /api/v1/waitlists, Then HTTP 400 Bad Request is returned.
  test('test_enqueue_waitlist_rejects_self_booking_with_400', async () => {
    const bookingDate = '2025-04-01';

    // User 1 already has a confirmed booking for D1 on this date
    simulatedBookings.push({
      id: 'existing-booking-self',
      user_id: 'usr_emp_1',
      resource_id: deskId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      status: 'confirmed'
    });

    const res = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({
        desk_id: deskId,
        booking_date: bookingDate
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already hold a confirmed reservation/i);
  });

  // Acceptance Criterion 4: Given an authenticated user viewing /api/v1/waitlists/me, When the response returns, Then only the user's entries and anonymized queue position are returned.
  test('test_get_my_waitlist_entries_returns_only_user_entries_with_anonymized_position', async () => {
    const bookingDate = '2025-04-01';

    // User 1 enqueues
    await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({ desk_id: deskId, booking_date: bookingDate });

    // User 2 enqueues
    await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken2}`)
      .send({ desk_id: deskId, booking_date: bookingDate });

    // User 2 requests their waitlists
    const res = await request(app)
      .get('/api/v1/waitlists/me')
      .set('Authorization', `Bearer ${employeeToken2}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items).toHaveLength(1);

    const entry = res.body.items[0];
    expect(entry.desk_id).toBe(deskId);
    expect(entry.queue_position).toBe(2);
    expect(entry.status).toBe('waiting');
    // Ensure no other user identity details leaked
    expect(res.body.items[0].user_id).toBeUndefined();
    expect(res.body.items[0].user_name).toBeUndefined();
    expect(res.body.items[0].user_email).toBeUndefined();
  });

  // Acceptance Criterion 5: Given an authenticated user, When calling DELETE /api/v1/waitlists/:id for their entry, Then the status is set to 'cancelled'.
  test('test_delete_waitlist_entry_by_owner', async () => {
    const bookingDate = '2025-04-01';

    // User 1 enqueues
    const postRes = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({ desk_id: deskId, booking_date: bookingDate });

    const entryId = postRes.body.id;

    // User 1 cancels their own entry
    const delRes = await request(app)
      .delete(`/api/v1/waitlists/${entryId}`)
      .set('Authorization', `Bearer ${employeeToken1}`);

    expect(delRes.status).toBe(200);
    expect(delRes.body.id).toBe(entryId);
    expect(delRes.body.status).toBe('cancelled');
    expect(delRes.body.cancelled_at).toBeDefined();

    expect(simulatedWaitlistEntries[0].status).toBe('cancelled');
    expect(simulatedWaitlistEntries[0].cancelled_by).toBe('usr_emp_1');
  });

  test('Non-owner DELETE /api/v1/waitlists/:id returns 403 Forbidden', async () => {
    const bookingDate = '2025-04-01';

    // User 1 enqueues
    const postRes = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({ desk_id: deskId, booking_date: bookingDate });

    const entryId = postRes.body.id;

    // User 2 tries to cancel User 1's entry -> 403 Forbidden
    const delRes = await request(app)
      .delete(`/api/v1/waitlists/${entryId}`)
      .set('Authorization', `Bearer ${employeeToken2}`);

    expect(delRes.status).toBe(403);
    expect(delRes.body.error).toMatch(/Forbidden/i);
    expect(simulatedWaitlistEntries[0].status).toBe('waiting');
  });

  test('Workplace manager can cancel any waitlist entry', async () => {
    const bookingDate = '2025-04-01';

    // User 1 enqueues
    const postRes = await request(app)
      .post('/api/v1/waitlists')
      .set('Authorization', `Bearer ${employeeToken1}`)
      .send({ desk_id: deskId, booking_date: bookingDate });

    const entryId = postRes.body.id;

    // Manager cancels User 1's entry
    const delRes = await request(app)
      .delete(`/api/v1/waitlists/${entryId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Desk scheduled for maintenance' });

    expect(delRes.status).toBe(200);
    expect(delRes.body.status).toBe('cancelled');
    expect(simulatedWaitlistEntries[0].status).toBe('cancelled');
    expect(simulatedWaitlistEntries[0].cancelled_by).toBe('usr_manager_1');
  });

  test('Unauthenticated calls to waitlist endpoints return 401 Unauthorized', async () => {
    const resPost = await request(app).post('/api/v1/waitlists').send({ desk_id: deskId, booking_date: '2025-04-01' });
    expect(resPost.status).toBe(401);

    const resGet = await request(app).get('/api/v1/waitlists/me');
    expect(resGet.status).toBe(401);

    const resDel = await request(app).delete(`/api/v1/waitlists/w-entry-1`);
    expect(resDel.status).toBe(401);
  });
});
