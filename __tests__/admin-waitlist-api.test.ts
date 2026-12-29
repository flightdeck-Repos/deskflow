import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../src/app';
import { WaitlistService } from '../src/services/waitlist-service';
import { WaitlistSettingsRepository } from '../src/repositories/waitlist-settings-repository';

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

describe('Workplace Administrator Waitlist Oversight & Configuration APIs', () => {
  const deskId = 'b0000000-0000-0000-0000-000000000001';
  const otherDeskId = 'b0000000-0000-0000-0000-000000000002';
  const floorId = 'a0000000-0000-0000-0000-000000000001';

  let mockPrisma: any;
  let waitlistServiceInstance: WaitlistService;
  let settingsRepoInstance: WaitlistSettingsRepository;
  let app: any;

  let simulatedWaitlistEntries: any[] = [];
  let simulatedSettings: any = null;

  let employeeToken: string;
  let managerToken: string;
  let adminToken: string;

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    employeeToken = createTestSignedJwt({
      sub: 'usr_emp_1',
      name: 'Standard Employee',
      email: 'employee@example.com',
      role: 'employee',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    managerToken = createTestSignedJwt({
      sub: 'usr_mgr_1',
      name: 'Workplace Manager',
      email: 'manager@example.com',
      role: 'workplace_manager',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    adminToken = createTestSignedJwt({
      sub: 'usr_admin_1',
      name: 'Workplace Admin',
      email: 'admin@example.com',
      role: 'workplace_admin',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
  });

  beforeEach(() => {
    simulatedWaitlistEntries = [];
    simulatedSettings = {
      id: 'settings-1',
      hold_duration_minutes: 15,
      updated_at: new Date('2026-04-01T08:00:00Z'),
      updated_by: null
    };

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
      waitlistEntry: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedWaitlistEntries.find((w) => w.id === where.id);
          return Promise.resolve(found || null);
        }),
        findMany: jest.fn().mockImplementation(({ where, take, skip }) => {
          let list = simulatedWaitlistEntries.filter((w) => {
            if (where.desk_id && w.desk_id !== where.desk_id) return false;
            if (where.user_id && w.user_id !== where.user_id) return false;
            if (where.status) {
              if (where.status.in && !where.status.in.includes(w.status)) return false;
              if (typeof where.status === 'string' && w.status !== where.status) return false;
            }
            if (where.booking_date) {
              const wDate = w.booking_date instanceof Date ? w.booking_date.toISOString().slice(0, 10) : String(w.booking_date).slice(0, 10);
              const targetDate = where.booking_date instanceof Date ? where.booking_date.toISOString().slice(0, 10) : String(where.booking_date).slice(0, 10);
              if (wDate !== targetDate) return false;
            }
            return true;
          });
          if (typeof skip === 'number') list = list.slice(skip);
          if (typeof take === 'number') list = list.slice(0, take);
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
            if (where.status) {
              if (where.status.in && !where.status.in.includes(w.status)) return false;
              if (typeof where.status === 'string' && w.status !== where.status) return false;
            }
            if (where.booking_date) {
              const wDate = w.booking_date instanceof Date ? w.booking_date.toISOString().slice(0, 10) : String(w.booking_date).slice(0, 10);
              const targetDate = where.booking_date instanceof Date ? where.booking_date.toISOString().slice(0, 10) : String(where.booking_date).slice(0, 10);
              if (wDate !== targetDate) return false;
            }
            if (where.OR) {
              const matched = where.OR.some((orCond: any) => {
                if (orCond.created_at?.lt) return w.created_at < orCond.created_at.lt;
                if (orCond.AND) {
                  const mCreated = orCond.AND.some((c: any) => c.created_at && w.created_at.getTime() === c.created_at.getTime());
                  const mId = orCond.AND.some((c: any) => c.id?.lte && w.id <= c.id.lte);
                  return mCreated && mId;
                }
                return false;
              });
              if (!matched) return false;
            }
            return true;
          }).length;
          return Promise.resolve(count);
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
      waitlistSettings: {
        findFirst: jest.fn().mockImplementation(() => Promise.resolve(simulatedSettings)),
        update: jest.fn().mockImplementation(({ where, data }) => {
          simulatedSettings = {
            ...simulatedSettings,
            ...data,
            updated_at: new Date()
          };
          return Promise.resolve(simulatedSettings);
        }),
        create: jest.fn().mockImplementation(({ data }) => {
          simulatedSettings = {
            id: 'settings-created',
            ...data,
            updated_at: new Date()
          };
          return Promise.resolve(simulatedSettings);
        })
      }
    };

    settingsRepoInstance = new WaitlistSettingsRepository(mockPrisma);
    waitlistServiceInstance = new WaitlistService(mockPrisma, settingsRepoInstance);
    app = createApp(undefined, undefined, waitlistServiceInstance);
  });

  // Acceptance Criterion 2: Given a standard employee, When requesting GET /api/v1/admin/waitlists or PUT /api/v1/admin/waitlist-settings, Then HTTP 403 Forbidden is returned.
  test('test_admin_waitlists_endpoint_requires_admin_role', async () => {
    // 1. Employee calling GET /api/v1/admin/waitlists -> 403 Forbidden
    const resGetEmp = await request(app)
      .get('/api/v1/admin/waitlists')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(resGetEmp.status).toBe(403);
    expect(resGetEmp.body.error).toMatch(/Forbidden/i);

    // 2. Workplace manager calling GET /api/v1/admin/waitlists -> 403 Forbidden (requires workplace_admin)
    const resGetMgr = await request(app)
      .get('/api/v1/admin/waitlists')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(resGetMgr.status).toBe(403);

    // 3. Employee calling PUT /api/v1/admin/waitlist-settings -> 403 Forbidden
    const resPutEmp = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ hold_duration_minutes: 30 });
    expect(resPutEmp.status).toBe(403);
    expect(resPutEmp.body.error).toMatch(/Forbidden/i);

    // 4. Workplace manager calling PUT /api/v1/admin/waitlist-settings -> 403 Forbidden
    const resPutMgr = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ hold_duration_minutes: 30 });
    expect(resPutMgr.status).toBe(403);

    // 5. Unauthenticated request -> 401 Unauthorized
    const resUnauth = await request(app)
      .get('/api/v1/admin/waitlists');
    expect(resUnauth.status).toBe(401);
  });

  // Acceptance Criterion 1: Given an authenticated Workplace Admin, When requesting GET /api/v1/admin/waitlists, Then all queues with user identities and timestamps are returned.
  test('test_admin_waitlists_returns_all_queues_with_identities', async () => {
    const bookingDate = '2025-04-10';
    const now = new Date();

    simulatedWaitlistEntries.push(
      {
        id: 'w-entry-1',
        desk_id: deskId,
        user_id: 'usr_emp_101',
        user_name: 'John Doe',
        user_email: 'johndoe@example.com',
        booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
        status: 'waiting',
        created_at: new Date(now.getTime() - 60000),
        updated_at: new Date(now.getTime() - 60000)
      },
      {
        id: 'w-entry-2',
        desk_id: deskId,
        user_id: 'usr_emp_102',
        user_name: 'Jane Smith',
        user_email: 'janesmith@example.com',
        booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
        status: 'waiting',
        created_at: new Date(now.getTime() - 30000),
        updated_at: new Date(now.getTime() - 30000)
      }
    );

    const res = await request(app)
      .get('/api/v1/admin/waitlists')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items).toHaveLength(2);

    const first = res.body.items[0];
    expect(first.id).toBe('w-entry-1');
    expect(first.desk_id).toBe(deskId);
    expect(first.desk_name).toBe('D-101');
    expect(first.user_id).toBe('usr_emp_101');
    expect(first.user_name).toBe('John Doe');
    expect(first.user_email).toBe('johndoe@example.com');
    expect(first.booking_date).toBe(bookingDate);
    expect(first.queue_position).toBe(1);
    expect(first.status).toBe('waiting');
    expect(first.created_at).toBeDefined();

    const second = res.body.items[1];
    expect(second.id).toBe('w-entry-2');
    expect(second.user_id).toBe('usr_emp_102');
    expect(second.user_name).toBe('Jane Smith');
    expect(second.user_email).toBe('janesmith@example.com');
    expect(second.queue_position).toBe(2);

    // Also verify admin cancellation endpoint DELETE /api/v1/admin/waitlists/:id
    const cancelRes = await request(app)
      .delete('/api/v1/admin/waitlists/w-entry-1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Administrative queue reset' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe('cancelled');
    expect(simulatedWaitlistEntries[0].status).toBe('cancelled');
    expect(simulatedWaitlistEntries[0].cancelled_by).toBe('usr_admin_1');
  });

  // Acceptance Criterion 3: Given a Workplace Admin, When updating hold_duration_minutes to 30, Then the configuration updates and subsequent hold windows use 30 minutes.
  test('test_update_waitlist_settings_success_and_range_validation', async () => {
    // 1. Successful update to 30 minutes
    const resSuccess = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hold_duration_minutes: 30 });

    expect(resSuccess.status).toBe(200);
    expect(resSuccess.body.hold_duration_minutes).toBe(30);
    expect(resSuccess.body.updated_by).toBe('usr_admin_1');
    expect(resSuccess.body.updated_at).toBeDefined();
    expect(simulatedSettings.hold_duration_minutes).toBe(30);

    // Subsequent retrieval reflects 30 minutes
    const currentSettings = await waitlistServiceInstance.getSettings();
    expect(currentSettings.hold_duration_minutes).toBe(30);

    // 2. Bounds validation: lower boundary 5 is valid
    const resMinBound = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hold_duration_minutes: 5 });
    expect(resMinBound.status).toBe(200);
    expect(resMinBound.body.hold_duration_minutes).toBe(5);

    // 3. Bounds validation: upper boundary 60 is valid
    const resMaxBound = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hold_duration_minutes: 60 });
    expect(resMaxBound.status).toBe(200);
    expect(resMaxBound.body.hold_duration_minutes).toBe(60);

    // 4. Out of bounds: 4 returns 400 Bad Request
    const resUnderBound = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hold_duration_minutes: 4 });
    expect(resUnderBound.status).toBe(400);
    expect(resUnderBound.body.error).toMatch(/between 5 and 60 minutes/i);

    // 5. Out of bounds: 61 returns 400 Bad Request
    const resOverBound = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hold_duration_minutes: 61 });
    expect(resOverBound.status).toBe(400);
    expect(resOverBound.body.error).toMatch(/between 5 and 60 minutes/i);

    // 6. Non-number input returns 400 Bad Request
    const resInvalidType = await request(app)
      .put('/api/v1/admin/waitlist-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hold_duration_minutes: 'thirty' });
    expect(resInvalidType.status).toBe(400);
  });
});
