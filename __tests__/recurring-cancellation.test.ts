import request from 'supertest';
import { createApp } from '../src/app';
import { BookingService } from '../src/services/booking-service';

describe('Recurring Series Creation and Cancellation Acceptance Tests', () => {
  const floorId = 'a0000000-0000-0000-0000-000000000001';
  const deskAId = 'b0000000-0000-0000-0000-000000000001';
  const deskBId = 'b0000000-0000-0000-0000-000000000002';

  let mockPrisma: any;
  let bookingService: BookingService;
  let app: any;

  let simulatedDbBookings: any[] = [];
  let simulatedDbSeries: any[] = [];
  let simulatedAuditLogs: any[] = [];

  const employeeToken = 'valid_token';     // usr_emp_1, role: employee
  const managerToken = 'manager_token';   // usr_manager_1, role: workplace_manager

  beforeEach(() => {
    simulatedDbBookings = [];
    simulatedDbSeries = [];
    simulatedAuditLogs = [];

    mockPrisma = {
      desk: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if ([deskAId, deskBId].includes(where.id)) {
            return Promise.resolve({
              id: where.id,
              floor_id: floorId,
              code: where.id === deskAId ? 'Desk A' : 'Desk B',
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
      recurringSeries: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          const s = simulatedDbSeries.find(item => item.id === where.id);
          return Promise.resolve(s || null);
        }),
        create: jest.fn().mockImplementation(({ data }) => {
          const s = {
            id: `series-${Math.random().toString(36).substring(2, 9)}`,
            ...data,
            created_at: new Date()
          };
          simulatedDbSeries.push(s);
          return Promise.resolve(s);
        }),
        update: jest.fn().mockImplementation(({ where, data }) => {
          const idx = simulatedDbSeries.findIndex(item => item.id === where.id);
          if (idx !== -1) {
            simulatedDbSeries[idx] = { ...simulatedDbSeries[idx], ...data };
            return Promise.resolve(simulatedDbSeries[idx]);
          }
          return Promise.resolve(null);
        })
      },
      booking: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          return Promise.resolve(
            simulatedDbBookings.filter(b => {
              if (where.series_id && b.series_id !== where.series_id) return false;
              if (where.resource_id && b.resource_id !== where.resource_id) return false;
              if (where.user_id && b.user_id !== where.user_id) return false;
              if (where.booking_date) {
                const bDateStr = b.booking_date instanceof Date ? b.booking_date.toISOString().slice(0, 10) : String(b.booking_date).slice(0, 10);
                const wDateStr = where.booking_date instanceof Date ? where.booking_date.toISOString().slice(0, 10) : String(where.booking_date).slice(0, 10);
                if (bDateStr !== wDateStr) return false;
              }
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
          const found = simulatedDbBookings.find(b => b.id === where.id);
          return Promise.resolve(found || null);
        }),
        create: jest.fn().mockImplementation(({ data }) => {
          const b = {
            id: `booking-${Math.random().toString(36).substring(2, 9)}`,
            ...data,
            created_at: new Date()
          };
          simulatedDbBookings.push(b);
          return Promise.resolve(b);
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
          const log = { id: `audit-${Math.random().toString(36).substring(2, 9)}`, ...data, created_at: new Date() };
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
          recurringSeries: mockPrisma.recurringSeries,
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

  // Acceptance Criterion unit test required by story prompt:
  // - test_cancel_booking_sets_status_cancelled_and_enforces_authorization
  test('test_cancel_booking_sets_status_cancelled_and_enforces_authorization', async () => {
    const bookingId = 'booking-auth-test-1';
    simulatedDbBookings.push({
      id: bookingId,
      user_id: 'usr_emp_1',
      resource_type: 'desk',
      resource_id: deskAId,
      floor_id: floorId,
      booking_date: new Date('2025-06-02T00:00:00.000Z'),
      start_time: '09:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    // 1. Employee owner cancels own booking -> 200 OK and status updated to cancelled
    const resOwner = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(resOwner.status).toBe(200);
    expect(resOwner.body.status).toBe('cancelled');

    const updatedBooking = simulatedDbBookings.find(b => b.id === bookingId);
    expect(updatedBooking.status).toBe('cancelled');

    // 2. Enforce authorization: another employee attempts to cancel without admin privileges
    const anotherBookingId = 'booking-auth-test-2';
    simulatedDbBookings.push({
      id: anotherBookingId,
      user_id: 'usr_different_user',
      resource_type: 'desk',
      resource_id: deskAId,
      floor_id: floorId,
      booking_date: new Date('2025-06-03T00:00:00.000Z'),
      start_time: '09:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    const resForbidden = await request(app)
      .delete(`/api/bookings/${anotherBookingId}`)
      .set('Authorization', `Bearer ${employeeToken}`); // usr_emp_1 is not usr_different_user

    expect(resForbidden.status).toBe(403);
    expect(resForbidden.body.error).toMatch(/Forbidden/i);
    expect(simulatedDbBookings.find(b => b.id === anotherBookingId).status).toBe('confirmed');
  });

  // Acceptance Criterion 1:
  // Given an employee submits a recurring booking request with 0 conflicts across all requested dates,
  // When the booking is processed,
  // Then all occurrences in the series are confirmed atomically.
  test('test_recurring_booking_zero_conflicts_confirms_all_occurrences_atomically', async () => {
    // 4 Mondays: 2025-06-02, 2025-06-09, 2025-06-16, 2025-06-23
    const res = await request(app)
      .post('/api/bookings/recurring')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskBId,
        resource_type: 'desk',
        start_time_of_day: '09:00',
        end_time_of_day: '17:00',
        days_of_week: [1], // Mondays
        start_date: '2025-06-02',
        end_date: '2025-06-23',
        skip_conflicts: false
      });

    expect(res.status).toBe(201);
    expect(res.body.series_id).toBeDefined();
    expect(res.body.created_count).toBe(4);
    expect(res.body.skipped_count).toBe(0);
    expect(res.body.bookings).toHaveLength(4);

    for (const b of res.body.bookings) {
      expect(b.status).toBe('confirmed');
      expect(b.start_time).toBe('09:00');
      expect(b.end_time).toBe('17:00');
    }

    // Verify all occurrences materialized in DB
    const seriesBookings = simulatedDbBookings.filter(b => b.series_id === res.body.series_id);
    expect(seriesBookings).toHaveLength(4);
    expect(seriesBookings.every(b => b.status === 'confirmed')).toBe(true);
  });

  // Acceptance Criterion 2:
  // Given an employee has a confirmed booking for Desk A from 09:00 to 12:00 on 2025-06-02,
  // When the employee submits a cancellation request for that booking,
  // Then the booking status updates to 'cancelled' and the time slot 09:00 to 12:00 becomes immediately available for other users to reserve.
  test('test_cancel_single_booking_sets_status_cancelled_and_releases_slot', async () => {
    const bookingDate = '2025-06-02';
    const bookingId = 'booking-desk-a-single';

    simulatedDbBookings.push({
      id: bookingId,
      user_id: 'usr_emp_1',
      resource_type: 'desk',
      resource_id: deskAId,
      floor_id: floorId,
      booking_date: new Date(`${bookingDate}T00:00:00.000Z`),
      start_time: '09:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    // Cancel the booking
    const deleteRes = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.status).toBe('cancelled');
    expect(simulatedDbBookings[0].status).toBe('cancelled');

    // Slot 09:00 - 12:00 is immediately available for another user to reserve
    const newBookingRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        resource_id: deskAId,
        resource_type: 'desk',
        floor_id: floorId,
        booking_date: bookingDate,
        start_time: '09:00',
        end_time: '12:00'
      });

    expect(newBookingRes.status).toBe(201);
    expect(newBookingRes.body.status).toBe('confirmed');
    expect(newBookingRes.body.start_time).toBe('09:00');
    expect(newBookingRes.body.end_time).toBe('12:00');
  });

  // Acceptance Criterion 3:
  // Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences,
  // When the employee cancels the entire recurring series,
  // Then all 8 future occurrences are marked as 'cancelled' and all corresponding slots are freed for new bookings.
  test('test_cancel_entire_recurring_series_cancels_all_future_occurrences_and_releases_slots', async () => {
    const seriesId = 'series-desk-b-8-occurrences';
    simulatedDbSeries.push({
      id: seriesId,
      user_id: 'usr_emp_1',
      resource_id: deskBId,
      resource_type: 'desk',
      days_of_week: [1],
      start_date: new Date('2025-06-02T00:00:00.000Z'),
      end_date: new Date('2025-07-21T00:00:00.000Z'),
      start_time_of_day: '09:00',
      end_time_of_day: '17:00',
      status: 'confirmed'
    });

    // Seed 8 confirmed future occurrences
    const mondayDates = [
      '2025-06-02', '2025-06-09', '2025-06-16', '2025-06-23',
      '2025-06-30', '2025-07-07', '2025-07-14', '2025-07-21'
    ];

    mondayDates.forEach((dateStr, idx) => {
      simulatedDbBookings.push({
        id: `booking-series-${idx + 1}`,
        series_id: seriesId,
        user_id: 'usr_emp_1',
        resource_type: 'desk',
        resource_id: deskBId,
        floor_id: floorId,
        booking_date: new Date(`${dateStr}T00:00:00.000Z`),
        start_time: '09:00',
        end_time: '17:00',
        status: 'confirmed'
      });
    });

    expect(simulatedDbBookings.filter(b => b.series_id === seriesId && b.status === 'confirmed')).toHaveLength(8);

    // Cancel entire recurring series
    const cancelSeriesRes = await request(app)
      .delete(`/api/bookings/series/${seriesId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(cancelSeriesRes.status).toBe(200);
    expect(cancelSeriesRes.body.series_id).toBe(seriesId);
    expect(cancelSeriesRes.body.cancelled_occurrences_count).toBe(8);
    expect(cancelSeriesRes.body.status).toBe('cancelled');

    // All 8 occurrences are marked cancelled
    const seriesBookings = simulatedDbBookings.filter(b => b.series_id === seriesId);
    expect(seriesBookings.every(b => b.status === 'cancelled')).toBe(true);

    // Slots are freed: another user can book any of those slots
    const newRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        resource_id: deskBId,
        resource_type: 'desk',
        floor_id: floorId,
        booking_date: '2025-06-02',
        start_time: '09:00',
        end_time: '17:00'
      });

    expect(newRes.status).toBe(201);
    expect(newRes.body.status).toBe('confirmed');
  });

  // Acceptance Criterion 4:
  // Given an employee owns a recurring booking series on Desk B with 8 confirmed future occurrences,
  // When the employee cancels only the occurrence on 2025-06-09,
  // Then only that single date is marked 'cancelled' while the remaining 7 occurrences stay confirmed.
  test('test_cancel_single_occurrence_of_recurring_series_leaves_other_occurrences_confirmed', async () => {
    const seriesId = 'series-desk-b-single-cancel';
    const mondayDates = [
      '2025-06-02', '2025-06-09', '2025-06-16', '2025-06-23',
      '2025-06-30', '2025-07-07', '2025-07-14', '2025-07-21'
    ];

    let occ20250609Id = '';
    mondayDates.forEach((dateStr, idx) => {
      const id = `booking-occ-${idx + 1}`;
      if (dateStr === '2025-06-09') {
        occ20250609Id = id;
      }
      simulatedDbBookings.push({
        id,
        series_id: seriesId,
        user_id: 'usr_emp_1',
        resource_type: 'desk',
        resource_id: deskBId,
        floor_id: floorId,
        booking_date: new Date(`${dateStr}T00:00:00.000Z`),
        start_time: '09:00',
        end_time: '17:00',
        status: 'confirmed'
      });
    });

    expect(occ20250609Id).toBeTruthy();

    // Cancel only the occurrence on 2025-06-09
    const cancelRes = await request(app)
      .delete(`/api/bookings/${occ20250609Id}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe('cancelled');

    // Verify only 2025-06-09 is cancelled and remaining 7 are confirmed
    const cancelledBooking = simulatedDbBookings.find(b => b.id === occ20250609Id);
    expect(cancelledBooking.status).toBe('cancelled');

    const confirmedOccurrences = simulatedDbBookings.filter(
      b => b.series_id === seriesId && b.status === 'confirmed'
    );
    expect(confirmedOccurrences).toHaveLength(7);

    const cancelledOccurrences = simulatedDbBookings.filter(
      b => b.series_id === seriesId && b.status === 'cancelled'
    );
    expect(cancelledOccurrences).toHaveLength(1);
    expect(cancelledOccurrences[0].id).toBe(occ20250609Id);
  });

  // Acceptance Criterion 5:
  // Given an employee attempts to cancel another user's reservation without administrator privileges,
  // When the cancellation request is evaluated,
  // Then the system rejects the request with an HTTP 403 Forbidden error.
  test('test_cancel_another_user_booking_without_admin_privileges_returns_403_forbidden', async () => {
    const bookingId = 'booking-other-user-desk';
    simulatedDbBookings.push({
      id: bookingId,
      user_id: 'usr_colleague_123',
      resource_type: 'desk',
      resource_id: deskAId,
      floor_id: floorId,
      booking_date: new Date('2025-06-02T00:00:00.000Z'),
      start_time: '09:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    // Employee usr_emp_1 attempts to cancel usr_colleague_123's booking
    const res = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Forbidden/i);
    expect(simulatedDbBookings[0].status).toBe('confirmed');

    // Also verify series cancellation returns 403 for non-owner employee
    const otherSeriesId = 'series-other-user';
    simulatedDbSeries.push({
      id: otherSeriesId,
      user_id: 'usr_colleague_123',
      resource_id: deskBId,
      resource_type: 'desk',
      status: 'confirmed'
    });

    const seriesRes = await request(app)
      .delete(`/api/bookings/series/${otherSeriesId}`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(seriesRes.status).toBe(403);
    expect(seriesRes.body.error).toMatch(/Forbidden/i);
  });
});
