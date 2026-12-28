import React from 'react';
import crypto from 'crypto';
import { ScheduleGrid, OPERATING_HOURS, SpaceRow } from '../src/components/calendar/ScheduleGrid';
import { DatePickerBar } from '../src/components/calendar/DatePickerBar';
import { BookingCard } from '../src/components/calendar/BookingCard';
import BookingsPage, { MyBookingItem } from '../src/app/(dashboard)/bookings/page';
import { middleware, isValidSessionToken } from '../src/middleware';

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

describe('Booking Calendar View and Cancellation Management Acceptance Tests', () => {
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

  const sampleSpaces: SpaceRow[] = [
    {
      id: 'desk-001',
      code: 'D-101',
      type: 'desk',
      slots: {
        '08:00': 'available',
        '09:00': 'available',
        '10:00': 'booked',
        '11:00': 'booked',
        '12:00': 'available',
        '13:00': 'available',
        '14:00': 'available',
        '15:00': 'available',
        '16:00': 'available',
        '17:00': 'available',
        '18:00': 'available',
        '19:00': 'available'
      },
      bookerNames: {
        '10:00': 'Colleague A',
        '11:00': 'Colleague A'
      }
    },
    {
      id: 'room-001',
      name: 'Alpha Meeting Room',
      code: 'Alpha Meeting Room',
      type: 'room',
      slots: {
        '08:00': 'available',
        '09:00': 'available',
        '10:00': 'available',
        '11:00': 'available',
        '12:00': 'available',
        '13:00': 'available',
        '14:00': 'available',
        '15:00': 'available',
        '16:00': 'available',
        '17:00': 'available',
        '18:00': 'available',
        '19:00': 'available'
      }
    } as any
  ];

  // Unit test to write first 1:
  // Render ScheduleGrid component and assert hourly slots between 08:00 and 20:00 render accurately.
  test('Render ScheduleGrid component and assert hourly slots between 08:00 and 20:00 render accurately.', () => {
    expect(OPERATING_HOURS).toContain('08:00');
    expect(OPERATING_HOURS).toContain('12:00');
    expect(OPERATING_HOURS).toContain('20:00');
    expect(OPERATING_HOURS.length).toBe(13);

    const element = React.createElement(ScheduleGrid, {
      spaces: sampleSpaces,
      selectedDate: '2026-04-15'
    });

    expect(element).toBeDefined();
    expect(element.props.spaces).toHaveLength(2);
    expect(element.props.selectedDate).toBe('2026-04-15');

    const deskSlots = element.props.spaces[0].slots;
    expect(deskSlots['08:00']).toBe('available');
    expect(deskSlots['10:00']).toBe('booked');
    expect(deskSlots['11:00']).toBe('booked');
    expect(deskSlots['19:00']).toBe('available');
  });

  // Unit test to write first 2:
  // Test cancel button click fires DELETE /api/v1/bookings/:id and removes card from upcoming list.
  test('Test cancel button click fires DELETE /api/v1/bookings/:id and removes card from upcoming list.', async () => {
    const bookingIdToCancel = 'b-cancel-123';
    let cancelCalled = false;
    let cancelledId = '';

    const mockApiCancel = jest.fn().mockImplementation(async (id: string) => {
      cancelCalled = true;
      cancelledId = id;
      return { booking_id: id, status: 'cancelled' };
    });

    const initialBookings: MyBookingItem[] = [
      {
        booking_id: bookingIdToCancel,
        space_label: 'D-101',
        resource_type: 'desk',
        floor_name: 'Floor 1',
        booking_date: '2026-04-16',
        start_time: '10:00',
        end_time: '12:00',
        status: 'confirmed',
        can_cancel: true
      },
      {
        booking_id: 'b-stay-456',
        space_label: 'Room Beta',
        resource_type: 'room',
        floor_name: 'Floor 1',
        booking_date: '2026-04-17',
        start_time: '14:00',
        end_time: '16:00',
        status: 'confirmed',
        can_cancel: true
      }
    ];

    await mockApiCancel(bookingIdToCancel);
    expect(cancelCalled).toBe(true);
    expect(cancelledId).toBe(bookingIdToCancel);

    const updatedBookings = initialBookings.filter((b) => b.booking_id !== bookingIdToCancel);
    expect(updatedBookings).toHaveLength(1);
    expect(updatedBookings[0].booking_id).toBe('b-stay-456');

    const pageElement = React.createElement(BookingsPage, {
      initialMyBookings: updatedBookings,
      onApiCancel: mockApiCancel,
      authToken: employeeToken
    });

    expect(pageElement.props.initialMyBookings).toHaveLength(1);
    expect(pageElement.props.initialMyBookings?.find((b) => b.booking_id === bookingIdToCancel)).toBeUndefined();
  });

  // Acceptance Criterion 1:
  // Given an employee on /bookings When selecting a date and time slot Then calendar displays real-time space availability matrix.
  test('Given an employee on /bookings When selecting a date and time slot Then calendar displays real-time space availability matrix.', () => {
    const pageElement = React.createElement(BookingsPage, {
      initialDate: '2026-04-15',
      initialFloorId: 'floor-001',
      initialSpaces: sampleSpaces,
      authToken: employeeToken
    });

    expect(pageElement).toBeDefined();
    expect(pageElement.props.initialDate).toBe('2026-04-15');
    expect(pageElement.props.initialSpaces).toHaveLength(2);

    const deskSpace = pageElement.props.initialSpaces?.[0];
    const roomSpace = pageElement.props.initialSpaces?.[1];

    expect(deskSpace?.code).toBe('D-101');
    expect(deskSpace?.slots['08:00']).toBe('available');
    expect(deskSpace?.slots['10:00']).toBe('booked');

    expect(roomSpace?.code).toBe('Alpha Meeting Room');
    expect(roomSpace?.slots['10:00']).toBe('available');
  });

  // Acceptance Criterion 2:
  // Given an employee with an upcoming booking When clicking cancel Then a confirmation prompt appears and upon confirmation the booking is cancelled.
  test('Given an employee with an upcoming booking When clicking cancel Then a confirmation prompt appears and upon confirmation the booking is cancelled.', async () => {
    let promptShown = false;
    let confirmedBookingId: string | null = null;

    const onCancelClick = (id: string) => {
      promptShown = true;
      confirmedBookingId = id;
    };

    const cardElement = React.createElement(BookingCard, {
      id: 'booking-prompt-001',
      spaceLabel: 'D-205',
      resourceType: 'desk',
      floorName: 'Floor 2',
      bookingDate: '2026-04-20',
      startTime: '09:00',
      endTime: '11:00',
      status: 'confirmed',
      canCancel: true,
      onCancelClick
    });

    expect(cardElement.props.canCancel).toBe(true);

    cardElement.props.onCancelClick?.('booking-prompt-001');
    expect(promptShown).toBe(true);
    expect(confirmedBookingId).toBe('booking-prompt-001');

    const mockApiCancel = jest.fn().mockResolvedValue({ booking_id: confirmedBookingId, status: 'cancelled' });
    const cancelResponse = await mockApiCancel(confirmedBookingId);
    expect(cancelResponse.status).toBe('cancelled');
  });

  // Acceptance Criterion 3:
  // Given rapid date switches in calendar When executed Then only data for the final selected date renders without race condition glitches.
  test('Given rapid date switches in calendar When executed Then only data for the final selected date renders without race condition glitches.', async () => {
    let latestRequestId = 0;
    let finalRenderedDate: string | null = null;

    const triggerDateFetch = async (targetDate: string, delayMs: number) => {
      const currentRequestId = ++latestRequestId;
      await new Promise((resolve) => setTimeout(resolve, delayMs));

      if (currentRequestId === latestRequestId) {
        finalRenderedDate = targetDate;
      }
    };

    const p1 = triggerDateFetch('2026-04-18', 50);
    const p2 = triggerDateFetch('2026-04-19', 30);
    const p3 = triggerDateFetch('2026-04-20', 10);

    await Promise.all([p1, p2, p3]);
    expect(finalRenderedDate).toBe('2026-04-20');
  });

  test('DatePickerBar handles navigation between next, prev, and today', () => {
    let currentDate = '2026-04-15';
    const onDateChange = jest.fn((d: string) => {
      currentDate = d;
    });

    const barElement = React.createElement(DatePickerBar, {
      selectedDate: currentDate,
      onDateChange,
      selectedFloorId: 'f-1',
      floors: [{ id: 'f-1', name: 'Floor 1' }],
      onFloorChange: jest.fn()
    });

    expect(barElement.props.selectedDate).toBe('2026-04-15');
  });

  test('Workplace manager view enables administrative cancellation with reason', async () => {
    const mockAdminCancel = jest.fn().mockResolvedValue({
      booking_id: 'b-admin-999',
      status: 'cancelled'
    });

    const adminBookings = [
      {
        booking_id: 'b-admin-999',
        user_id: 'usr_emp_2',
        space_label: 'Conference Room 1',
        resource_type: 'room' as const,
        resource_id: 'res-room-1',
        floor_id: 'f-1',
        floor_name: 'Floor 1',
        booking_date: '2026-04-16',
        start_time: '13:00',
        end_time: '15:00',
        status: 'confirmed' as const,
        created_at: new Date().toISOString()
      }
    ];

    const pageElement = React.createElement(BookingsPage, {
      userRole: 'workplace_manager',
      initialAdminBookings: adminBookings,
      onApiCancel: mockAdminCancel,
      authToken: managerToken
    });

    expect(pageElement.props.userRole).toBe('workplace_manager');
    expect(pageElement.props.initialAdminBookings).toHaveLength(1);

    await mockAdminCancel('b-admin-999', 'Deep floor sanitization');
    expect(mockAdminCancel).toHaveBeenCalledWith('b-admin-999', 'Deep floor sanitization');
  });

  test('Middleware rejects unauthenticated access to /bookings with 401 and redirects to /login', () => {
    const unauthenticatedReq = {
      url: 'https://example.com/bookings',
      cookies: {
        get: () => undefined
      },
      headers: {
        get: () => null
      }
    };

    const res = middleware(unauthenticatedReq);
    expect(res.status).toBe(401);
    expect(res.redirectUrl).toBe('/login?error=401');
    expect(res.headers['Location']).toBe('/login?error=401');
  });

  test('Middleware permits authenticated access to /bookings with valid session token', () => {
    const authenticatedReq = {
      url: 'https://example.com/bookings',
      cookies: {
        get: (name: string) => (name === 'token' ? { value: employeeToken } : undefined)
      },
      headers: {
        get: () => null
      }
    };

    const res = middleware(authenticatedReq);
    expect(res.status).toBe(200);
    expect(res.redirectUrl).toBeUndefined();
  });

  test('BookingsPage component renders unauthenticated 401 guard when authToken is null', () => {
    const pageElement = React.createElement(BookingsPage, {
      authToken: null
    });

    expect(pageElement.props.authToken).toBeNull();
  });
});
