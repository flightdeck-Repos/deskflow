import request from 'supertest';
import { createApp } from '../src/app';
import {
  BookingService,
  expandWeeklyRecurrence,
  BookingValidationError
} from '../services/booking-service';

describe('Recurrence Rule Expansion and Dry-Run Conflict Validation', () => {
  const floorId = 'a0000000-0000-0000-0000-000000000001';
  const deskBId = 'b0000000-0000-0000-0000-000000000002';
  const deskCId = 'b0000000-0000-0000-0000-000000000003';
  const deskAltId = 'b0000000-0000-0000-0000-000000000004';

  let mockPrisma: any;
  let bookingService: BookingService;
  let app: any;

  let simulatedDbBookings: any[] = [];
  const employeeToken = 'valid_token';

  beforeEach(() => {
    simulatedDbBookings = [];

    mockPrisma = {
      desk: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if ([deskBId, deskCId, deskAltId].includes(where.id)) {
            return Promise.resolve({
              id: where.id,
              floor_id: floorId,
              code: where.id === deskBId ? 'Desk B' : where.id === deskCId ? 'Desk C' : 'Desk Alt',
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
        create: jest.fn().mockImplementation(({ data }) => {
          return Promise.resolve({
            id: 'series-uuid-test',
            ...data
          });
        })
      },
      booking: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          return Promise.resolve(
            simulatedDbBookings.filter(b => {
              if (where.resource_id && b.resource_id !== where.resource_id) return false;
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
        create: jest.fn().mockImplementation(({ data }) => {
          const newRec = {
            id: `booking-${Math.random().toString(36).substring(2, 9)}`,
            ...data,
            created_at: new Date()
          };
          simulatedDbBookings.push(newRec);
          return Promise.resolve(newRec);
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
          $executeRawUnsafe: mockPrisma.$executeRawUnsafe,
          $queryRaw: mockPrisma.$queryRaw
        });
      })
    };

    bookingService = new BookingService(mockPrisma);
    app = createApp(undefined, bookingService);
  });

  // Acceptance unit test specified in requirements
  test('test_expand_weekly_recurrence_generates_correct_dates_and_enforces_90_day_limit', () => {
    // 2025-06-02 is Monday. 2025-06-30 is Monday.
    // Days of week: Monday (1) and Friday (5)
    const dates = expandWeeklyRecurrence('2025-06-02', '2025-06-30', [1, 5]);

    // Expected Mondays and Fridays in June 2025:
    // Mon 2025-06-02, Fri 2025-06-06
    // Mon 2025-06-09, Fri 2025-06-13
    // Mon 2025-06-16, Fri 2025-06-20
    // Mon 2025-06-23, Fri 2025-06-27
    // Mon 2025-06-30
    expect(dates).toEqual([
      '2025-06-02',
      '2025-06-06',
      '2025-06-09',
      '2025-06-13',
      '2025-06-16',
      '2025-06-20',
      '2025-06-23',
      '2025-06-27',
      '2025-06-30'
    ]);
    expect(dates.length).toBe(9);

    // Enforces 90 day limit: start 2025-01-01 to end 2025-04-10 (> 90 days)
    expect(() => {
      expandWeeklyRecurrence('2025-01-01', '2025-04-10', [1]);
    }).toThrow(BookingValidationError);

    // Exactly 90 days: 2025-01-01 to 2025-04-01 is 90 days -> allowed
    const valid90Days = expandWeeklyRecurrence('2025-01-01', '2025-04-01', [3]); // Wednesdays
    expect(valid90Days.length).toBeGreaterThan(0);

    // Empty days of week -> rejects
    expect(() => {
      expandWeeklyRecurrence('2025-06-02', '2025-06-30', []);
    }).toThrow(BookingValidationError);

    // end_date before start_date -> rejects
    expect(() => {
      expandWeeklyRecurrence('2025-06-30', '2025-06-02', [1]);
    }).toThrow(BookingValidationError);
  });

  // Acceptance Criterion 1:
  // Given an employee selects Desk B from 09:00 to 17:00,
  // When the employee sets recurrence to every Monday and Friday from 2025-06-02 to 2025-06-30,
  // Then the system generates 9 reservation occurrences matching each Monday and Friday within that date range.
  test('Given an employee selects Desk B from 09:00 to 17:00, When the employee sets recurrence to every Monday and Friday from 2025-06-02 to 2025-06-30, Then the system generates 9 reservation occurrences matching each Monday and Friday within that date range', async () => {
    const res = await request(app)
      .post('/api/bookings/recurring/validate')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskBId,
        resource_type: 'desk',
        start_time_of_day: '09:00',
        end_time_of_day: '17:00',
        days_of_week: [1, 5],
        start_date: '2025-06-02',
        end_date: '2025-06-30'
      });

    expect(res.status).toBe(200);
    expect(res.body.total_occurrences).toBe(9);
    expect(res.body.conflicts_count).toBe(0);
    expect(res.body.occurrences).toHaveLength(9);

    const generatedDates = res.body.occurrences.map((o: any) => o.date);
    expect(generatedDates).toEqual([
      '2025-06-02',
      '2025-06-06',
      '2025-06-09',
      '2025-06-13',
      '2025-06-16',
      '2025-06-20',
      '2025-06-23',
      '2025-06-27',
      '2025-06-30'
    ]);

    for (const occ of res.body.occurrences) {
      expect(occ.start_time).toBe('09:00');
      expect(occ.end_time).toBe('17:00');
      expect(occ.has_conflict).toBe(false);
      expect(occ.conflicting_booking_id).toBeNull();
    }
  });

  // Acceptance Criterion 2:
  // Given an employee requests a recurring booking for every Friday across 4 weeks on Desk C,
  // When Friday of week 2 is already booked by another user,
  // Then the system highlights the conflict on week 2 and allows the employee to skip the conflicted date or select an alternate desk.
  test('Given an employee requests a recurring booking for every Friday across 4 weeks on Desk C, When Friday of week 2 is already booked by another user, Then the system highlights the conflict on week 2 and allows the employee to skip the conflicted date or select an alternate desk.', async () => {
    // 4 Fridays:
    // Week 1: 2025-06-06
    // Week 2: 2025-06-13 (Conflicted)
    // Week 3: 2025-06-20
    // Week 4: 2025-06-27
    const week2Date = '2025-06-13';
    const conflictingBookingId = 'existing-conflict-booking-id';

    // Seed conflict on Desk C for Week 2 (10:00 - 12:00 overlaps requested 09:00 - 17:00)
    simulatedDbBookings.push({
      id: conflictingBookingId,
      user_id: 'other_user',
      resource_type: 'desk',
      resource_id: deskCId,
      floor_id: floorId,
      booking_date: new Date(`${week2Date}T00:00:00.000Z`),
      start_time: '10:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    // 1. Validate dry run: Highlights conflict on week 2
    const validateRes = await request(app)
      .post('/api/bookings/recurring/validate')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskCId,
        resource_type: 'desk',
        start_time_of_day: '09:00',
        end_time_of_day: '17:00',
        days_of_week: [5], // Friday
        start_date: '2025-06-06',
        end_date: '2025-06-27'
      });

    expect(validateRes.status).toBe(200);
    expect(validateRes.body.total_occurrences).toBe(4);
    expect(validateRes.body.conflicts_count).toBe(1);

    const occurrences = validateRes.body.occurrences;
    expect(occurrences[0]).toMatchObject({ date: '2025-06-06', has_conflict: false, conflicting_booking_id: null });
    // Week 2 highlights conflict and references existing booking
    expect(occurrences[1]).toMatchObject({ date: '2025-06-13', has_conflict: true, conflicting_booking_id: conflictingBookingId });
    expect(occurrences[2]).toMatchObject({ date: '2025-06-20', has_conflict: false, conflicting_booking_id: null });
    expect(occurrences[3]).toMatchObject({ date: '2025-06-27', has_conflict: false, conflicting_booking_id: null });

    // 2. Option A: Employee skips the conflicted date when creating series
    const skipConflictedRes = await request(app)
      .post('/api/bookings/recurring')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskCId,
        resource_type: 'desk',
        start_time_of_day: '09:00',
        end_time_of_day: '17:00',
        days_of_week: [5],
        start_date: '2025-06-06',
        end_date: '2025-06-27',
        skip_conflicts: true
      });

    expect(skipConflictedRes.status).toBe(201);
    expect(skipConflictedRes.body.created_count).toBe(3);
    expect(skipConflictedRes.body.skipped_count).toBe(1);
    const createdDates = skipConflictedRes.body.bookings.map((b: any) => b.date);
    expect(createdDates).toEqual(['2025-06-06', '2025-06-20', '2025-06-27']);
    expect(createdDates).not.toContain('2025-06-13');

    // 3. Option B: Employee selects an alternate desk (Desk Alt) that has no conflict
    const alternateDeskRes = await request(app)
      .post('/api/bookings/recurring/validate')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskAltId,
        resource_type: 'desk',
        start_time_of_day: '09:00',
        end_time_of_day: '17:00',
        days_of_week: [5],
        start_date: '2025-06-06',
        end_date: '2025-06-27'
      });

    expect(alternateDeskRes.status).toBe(200);
    expect(alternateDeskRes.body.total_occurrences).toBe(4);
    expect(alternateDeskRes.body.conflicts_count).toBe(0);
    expect(alternateDeskRes.body.occurrences.every((o: any) => !o.has_conflict)).toBe(true);
  });

  // Validation error when committing with conflicts and skip_conflicts is false
  test('Submitting recurring booking with conflicts without skip_conflicts returns 409 Conflict', async () => {
    simulatedDbBookings.push({
      id: 'conflict-id',
      user_id: 'other_user',
      resource_type: 'desk',
      resource_id: deskCId,
      floor_id: floorId,
      booking_date: new Date('2025-06-13T00:00:00.000Z'),
      start_time: '10:00',
      end_time: '12:00',
      status: 'confirmed'
    });

    const res = await request(app)
      .post('/api/bookings/recurring')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        resource_id: deskCId,
        resource_type: 'desk',
        start_time_of_day: '09:00',
        end_time_of_day: '17:00',
        days_of_week: [5],
        start_date: '2025-06-06',
        end_date: '2025-06-27',
        skip_conflicts: false
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Conflicting bookings exist/i);
  });
});
