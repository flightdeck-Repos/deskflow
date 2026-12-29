import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../src/app';
import { WaitlistService } from '../src/services/waitlist-service';
import { DeskCancellationListener } from '../src/services/waitlist-cancellation-listener';
import { WaitlistExpirationWorker } from '../src/services/waitlist-expiration-worker';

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

describe('Waitlist Cancellation Listener, Cascade Worker, and Claim API', () => {
  const deskId = 'b0000000-0000-0000-0000-000000000001';
  const floorId = 'a0000000-0000-0000-0000-000000000001';
  const bookingDateStr = '2025-05-10';

  let mockPrisma: any;
  let waitlistServiceInstance: WaitlistService;
  let cancellationListener: DeskCancellationListener;
  let expirationWorker: WaitlistExpirationWorker;
  let app: any;

  let simulatedWaitlistEntries: any[] = [];
  let simulatedBookings: any[] = [];
  let simulatedAuditLogs: any[] = [];

  let employeeToken1: string;
  let employeeToken2: string;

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
  });

  beforeEach(() => {
    simulatedWaitlistEntries = [];
    simulatedBookings = [];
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
      booking: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          return Promise.resolve(simulatedBookings.find((b) => b.id === where.id) || null);
        }),
        findFirst: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedBookings.find((b) => {
            if (where.user_id && b.user_id !== where.user_id) return false;
            if (where.resource_id && b.resource_id !== where.resource_id) return false;
            if (where.status && b.status !== where.status) return false;
            return true;
          });
          return Promise.resolve(found || null);
        }),
        create: jest.fn().mockImplementation(({ data }) => {
          const newBooking = {
            id: `booking-${simulatedBookings.length + 1}`,
            ...data,
            created_at: new Date()
          };
          simulatedBookings.push(newBooking);
          return Promise.resolve(newBooking);
        })
      },
      bookingAuditLog: {
        create: jest.fn().mockImplementation(({ data }) => {
          const log = { id: `log-${simulatedAuditLogs.length + 1}`, ...data, created_at: new Date() };
          simulatedAuditLogs.push(log);
          return Promise.resolve(log);
        })
      },
      waitlistEntry: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedWaitlistEntries.find((w) => w.id === where.id);
          return Promise.resolve(found || null);
        }),
        findFirst: jest.fn().mockImplementation(({ where }) => {
          const found = simulatedWaitlistEntries.find((w) => {
            if (where.desk_id && w.desk_id !== where.desk_id) return false;
            if (where.user_id && w.user_id !== where.user_id) return false;
            if (where.status) {
              if (where.status.in && !where.status.in.includes(w.status)) return false;
              if (typeof where.status === 'string' && w.status !== where.status) return false;
            }
            return true;
          });
          return Promise.resolve(found || null);
        }),
        findMany: jest.fn().mockImplementation(({ where }) => {
          return Promise.resolve(
            simulatedWaitlistEntries.filter((w) => {
              if (where.status && w.status !== where.status) return false;
              if (where.hold_expires_at?.lte && !(w.hold_expires_at <= where.hold_expires_at.lte)) return false;
              return true;
            })
          );
        }),
        count: jest.fn().mockImplementation(() => Promise.resolve(1)),
        create: jest.fn().mockImplementation(({ data }) => {
          const newEntry = {
            id: `w-${simulatedWaitlistEntries.length + 1}`,
            ...data,
            created_at: new Date(),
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
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn().mockImplementation(async (callback) => {
        return await callback(mockPrisma);
      })
    };

    const mockSettingsRepo: any = {
      getSettings: jest.fn().mockResolvedValue({
        id: 'settings-1',
        hold_duration_minutes: 15,
        updated_at: new Date(),
        updated_by: null
      })
    };

    cancellationListener = new DeskCancellationListener(mockPrisma, mockSettingsRepo);
    expirationWorker = new WaitlistExpirationWorker(mockPrisma, mockSettingsRepo, cancellationListener);
    waitlistServiceInstance = new WaitlistService(mockPrisma, mockSettingsRepo);
    app = createApp(undefined, undefined, waitlistServiceInstance);
  });

  // Acceptance Criterion 1:
  // Given desk D1 is cancelled with queued users,
  // When cancellation event fires,
  // Then top waitlisted user transitions to 'notified' with hold_expires_at set and notification dispatched within 60s.
  test('test_cancellation_listener_notifies_first_in_queue', async () => {
    // Seed queue with two users: User 1 (earlier) and User 2 (later)
    const entry1 = {
      id: 'w-entry-1',
      desk_id: deskId,
      user_id: 'usr_emp_1',
      booking_date: new Date(`${bookingDateStr}T00:00:00.000Z`),
      status: 'waiting',
      created_at: new Date(Date.now() - 10000),
      updated_at: new Date(Date.now() - 10000)
    };
    const entry2 = {
      id: 'w-entry-2',
      desk_id: deskId,
      user_id: 'usr_emp_2',
      booking_date: new Date(`${bookingDateStr}T00:00:00.000Z`),
      status: 'waiting',
      created_at: new Date(Date.now() - 5000),
      updated_at: new Date(Date.now() - 5000)
    };
    simulatedWaitlistEntries.push(entry1, entry2);

    // Cancel desk D1 event fires
    const startTime = Date.now();
    const notification = await cancellationListener.handleDeskCancelled({
      bookingId: 'booking-cancel-123',
      deskId,
      bookingDate: bookingDateStr,
      cancelledBy: 'usr_original_booker',
      cancelledAt: new Date()
    });

    const elapsedMs = Date.now() - startTime;
    expect(elapsedMs).toBeLessThan(60000); // Dispatched well within 60s

    expect(notification).not.toBeNull();
    expect(notification?.waitlistEntryId).toBe('w-entry-1');
    expect(notification?.userId).toBe('usr_emp_1');
    expect(notification?.holdExpiresAt).toBeDefined();

    // Verify entry1 in DB is 'notified' with hold_expires_at ~15m in future
    const updatedEntry1 = simulatedWaitlistEntries.find((w) => w.id === 'w-entry-1');
    expect(updatedEntry1.status).toBe('notified');
    expect(updatedEntry1.hold_expires_at).toBeDefined();
    expect(new Date(updatedEntry1.hold_expires_at).getTime()).toBeGreaterThan(Date.now());

    // User 2 remains waiting
    const updatedEntry2 = simulatedWaitlistEntries.find((w) => w.id === 'w-entry-2');
    expect(updatedEntry2.status).toBe('waiting');
  });

  // Acceptance Criterion 2:
  // Given a notified user within the hold window,
  // When calling POST /api/v1/waitlists/:id/claim,
  // Then desk is booked and entry status transitions to 'claimed'.
  test('test_claim_desk_within_hold_window_succeeds', async () => {
    const holdExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const entryId = 'b0000000-0000-0000-0000-000000000099';

    simulatedWaitlistEntries.push({
      id: entryId,
      desk_id: deskId,
      user_id: 'usr_emp_1',
      booking_date: new Date(`${bookingDateStr}T00:00:00.000Z`),
      status: 'notified',
      notified_at: new Date(),
      hold_expires_at: holdExpiresAt,
      created_at: new Date(),
      updated_at: new Date()
    });

    const res = await request(app)
      .post(`/api/v1/waitlists/${entryId}/claim`)
      .set('Authorization', `Bearer ${employeeToken1}`);

    expect(res.status).toBe(200);
    expect(res.body.booking_id).toBeDefined();
    expect(res.body.desk_id).toBe(deskId);
    expect(res.body.status).toBe('confirmed');

    // Verify entry transitioned to 'claimed'
    const entry = simulatedWaitlistEntries.find((w) => w.id === entryId);
    expect(entry.status).toBe('claimed');
    expect(entry.claimed_at).toBeDefined();

    // Verify confirmed booking created in DB
    expect(simulatedBookings).toHaveLength(1);
    expect(simulatedBookings[0].user_id).toBe('usr_emp_1');
    expect(simulatedBookings[0].resource_id).toBe(deskId);
    expect(simulatedBookings[0].status).toBe('confirmed');
  });

  // Acceptance Criterion 2 (boundary check):
  // Given a notified user whose hold window has elapsed,
  // When calling POST /api/v1/waitlists/:id/claim,
  // Then return 410 Gone.
  test('test_claim_desk_after_expiration_returns_410', async () => {
    const expiredHoldTime = new Date(Date.now() - 10000); // Expired 10 seconds ago
    const entryId = 'b0000000-0000-0000-0000-000000000088';

    simulatedWaitlistEntries.push({
      id: entryId,
      desk_id: deskId,
      user_id: 'usr_emp_1',
      booking_date: new Date(`${bookingDateStr}T00:00:00.000Z`),
      status: 'notified',
      notified_at: new Date(Date.now() - 20 * 60 * 1000),
      hold_expires_at: expiredHoldTime,
      created_at: new Date(),
      updated_at: new Date()
    });

    const res = await request(app)
      .post(`/api/v1/waitlists/${entryId}/claim`)
      .set('Authorization', `Bearer ${employeeToken1}`);

    expect(res.status).toBe(410);
    expect(res.body.error).toMatch(/Hold window has expired/i);

    // Verify no booking was created
    expect(simulatedBookings).toHaveLength(0);
  });

  // Acceptance Criterion 3:
  // Given a notified user whose hold window has elapsed,
  // When background worker runs,
  // Then entry transitions to 'expired' and next queued user transitions to 'notified'.
  test('test_worker_cascades_to_next_candidate_on_expiry', async () => {
    const expiredHoldTime = new Date(Date.now() - 60000); // 1 minute ago

    // Entry 1: notified but expired
    const entry1 = {
      id: 'w-entry-expired',
      desk_id: deskId,
      user_id: 'usr_emp_1',
      booking_date: new Date(`${bookingDateStr}T00:00:00.000Z`),
      status: 'notified',
      notified_at: new Date(Date.now() - 16 * 60 * 1000),
      hold_expires_at: expiredHoldTime,
      created_at: new Date(Date.now() - 20 * 60 * 1000),
      updated_at: new Date()
    };

    // Entry 2: next waiting employee in FIFO queue
    const entry2 = {
      id: 'w-entry-next',
      desk_id: deskId,
      user_id: 'usr_emp_2',
      booking_date: new Date(`${bookingDateStr}T00:00:00.000Z`),
      status: 'waiting',
      created_at: new Date(Date.now() - 15 * 60 * 1000),
      updated_at: new Date()
    };

    simulatedWaitlistEntries.push(entry1, entry2);

    // Run expiration cascade cycle
    const cascadeResult = await expirationWorker.runCascadeCycle();

    expect(cascadeResult.expiredCount).toBe(1);
    expect(cascadeResult.cascadedNotifications).toHaveLength(1);

    // Verify Entry 1 transitioned to 'expired'
    expect(entry1.status).toBe('expired');

    // Verify Entry 2 transitioned to 'notified' with new hold window
    expect(entry2.status).toBe('notified');
    expect(entry2.hold_expires_at).toBeDefined();
    expect(new Date(entry2.hold_expires_at).getTime()).toBeGreaterThan(Date.now());

    // Verify notification was recorded for candidate 2
    expect(cascadeResult.cascadedNotifications[0].userId).toBe('usr_emp_2');
    expect(cascadeResult.cascadedNotifications[0].waitlistEntryId).toBe('w-entry-next');
  });
});
