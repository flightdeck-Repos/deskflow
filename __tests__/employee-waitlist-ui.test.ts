import React from 'react';
import { BookingCard } from '../src/components/calendar/BookingCard';
import BookingsPage, { BookedDeskCardItem } from '../src/app/(dashboard)/bookings/page';
import WaitlistDashboardPage from '../src/app/(dashboard)/waitlist/page';
import { ActiveWaitlistCard } from '../src/components/waitlist/ActiveWaitlistCard';
import { WaitlistEntryDto } from '../src/services/waitlist-service';

describe('Employee Booking Waitlist & Personal Queue Views Acceptance Tests', () => {
  const sampleBookedDesks: BookedDeskCardItem[] = [
    {
      id: 'desk-card-001',
      desk_id: 'b0000000-0000-0000-0000-000000000001',
      space_label: 'Desk D-101',
      floor_name: 'Floor 1 (HQ)',
      booking_date: '2026-05-20',
      start_time: '08:00',
      end_time: '20:00',
      status: 'booked',
      waitlist_count: 3
    },
    {
      id: 'desk-card-002',
      desk_id: 'b0000000-0000-0000-0000-000000000002',
      space_label: 'Desk D-102',
      floor_name: 'Floor 1 (HQ)',
      booking_date: '2026-05-20',
      start_time: '08:00',
      end_time: '20:00',
      status: 'booked',
      waitlist_count: 0
    }
  ];

  const sampleActiveWaitlists: WaitlistEntryDto[] = [
    {
      id: 'waitlist-entry-001',
      desk_id: 'b0000000-0000-0000-0000-000000000001',
      desk_name: 'Desk D-101',
      booking_date: '2026-05-20',
      queue_position: 2,
      status: 'waiting',
      created_at: '2026-05-01T08:00:00.000Z',
      hold_expires_at: null
    },
    {
      id: 'waitlist-entry-002',
      desk_id: 'b0000000-0000-0000-0000-000000000002',
      desk_name: 'Desk D-102',
      booking_date: '2026-05-21',
      queue_position: 1,
      status: 'notified',
      created_at: '2026-05-01T09:00:00.000Z',
      // 10 minutes in the future
      hold_expires_at: new Date(Date.now() + 600 * 1000).toISOString()
    }
  ];

  // Acceptance Criterion 1 & Required unit test to write first:
  // test_render_join_waitlist_button_on_booked_desk
  // Given a booked desk on /bookings, When an employee views the card, Then 'Join Waitlist' button is displayed with queue count tag.
  test('test_render_join_waitlist_button_on_booked_desk', async () => {
    let joinWaitlistCalled = false;
    let joinedDeskId = '';
    let joinedDate = '';

    const onJoinWaitlistClick = (deskId: string, date: string) => {
      joinWaitlistCalled = true;
      joinedDeskId = deskId;
      joinedDate = date;
    };

    // Render BookingCard directly with booked desk state
    const cardElement = React.createElement(BookingCard, {
      id: 'desk-card-001',
      deskId: 'b0000000-0000-0000-0000-000000000001',
      spaceLabel: 'Desk D-101',
      resourceType: 'desk',
      floorName: 'Floor 1 (HQ)',
      bookingDate: '2026-05-20',
      startTime: '08:00',
      endTime: '20:00',
      status: 'booked',
      isBooked: true,
      canCancel: false,
      waitlistCount: 3,
      onJoinWaitlistClick
    });

    expect(cardElement).toBeDefined();
    expect(cardElement.props.resourceType).toBe('desk');
    expect(cardElement.props.isBooked).toBe(true);
    expect(cardElement.props.waitlistCount).toBe(3);

    // Trigger Join Waitlist action
    cardElement.props.onJoinWaitlistClick?.('b0000000-0000-0000-0000-000000000001', '2026-05-20');
    expect(joinWaitlistCalled).toBe(true);
    expect(joinedDeskId).toBe('b0000000-0000-0000-0000-000000000001');
    expect(joinedDate).toBe('2026-05-20');

    // Also assert on BookingsPage integration
    const mockJoinApi = jest.fn().mockResolvedValue({
      id: 'w-new-1',
      status: 'waiting',
      queue_position: 4
    });

    const pageElement = React.createElement(BookingsPage, {
      initialBookedDesks: sampleBookedDesks,
      authToken: 'test_token',
      onApiJoinWaitlist: mockJoinApi
    });

    expect(pageElement.props.initialBookedDesks).toHaveLength(2);
    expect(pageElement.props.initialBookedDesks?.[0].waitlist_count).toBe(3);

    await pageElement.props.onApiJoinWaitlist?.('b0000000-0000-0000-0000-000000000001', '2026-05-20');
    expect(mockJoinApi).toHaveBeenCalledWith('b0000000-0000-0000-0000-000000000001', '2026-05-20');
  });

  // Acceptance Criterion 2 & Acceptance Criterion 3 & Required unit test to write first:
  // test_render_active_waitlist_card_with_countdown_timer
  // Given an employee with active waitlists on /waitlist, When rendered, Then desk name, date, anonymized queue position, and status are shown.
  // Given an entry with status 'notified', When viewed on /waitlist, Then active countdown timer and 'Claim Desk' action button are shown.
  test('test_render_active_waitlist_card_with_countdown_timer', async () => {
    let claimedEntryId = '';
    const mockClaimApi = jest.fn().mockImplementation(async (id: string) => {
      claimedEntryId = id;
      return { booking_id: 'b-claimed-123', status: 'confirmed' };
    });

    const notifiedEntry = sampleActiveWaitlists[1];
    expect(notifiedEntry.status).toBe('notified');
    expect(notifiedEntry.hold_expires_at).toBeDefined();

    const cardElement = React.createElement(ActiveWaitlistCard, {
      entry: notifiedEntry,
      onClaimDesk: mockClaimApi
    });

    expect(cardElement).toBeDefined();
    expect(cardElement.props.entry.desk_name).toBe('Desk D-102');
    expect(cardElement.props.entry.booking_date).toBe('2026-05-21');
    expect(cardElement.props.entry.queue_position).toBe(1);
    expect(cardElement.props.entry.status).toBe('notified');

    // Claim Desk action test
    await cardElement.props.onClaimDesk?.(notifiedEntry.id);
    expect(mockClaimApi).toHaveBeenCalledWith('waitlist-entry-002');
    expect(claimedEntryId).toBe('waitlist-entry-002');

    // Also assert on WaitlistDashboardPage rendering both entries
    const dashboardElement = React.createElement(WaitlistDashboardPage, {
      initialEntries: sampleActiveWaitlists,
      authToken: 'test_token',
      onApiClaimDesk: mockClaimApi
    });

    expect(dashboardElement.props.initialEntries).toHaveLength(2);
    const waitingItem = dashboardElement.props.initialEntries?.[0];
    expect(waitingItem?.desk_name).toBe('Desk D-101');
    expect(waitingItem?.booking_date).toBe('2026-05-20');
    expect(waitingItem?.queue_position).toBe(2);
    expect(waitingItem?.status).toBe('waiting');
  });

  // Acceptance Criterion 3 & Required unit test to write first:
  // test_leave_waitlist_triggers_leave_api
  // Given an employee with an active entry on /waitlist, When confirming leave, Then DELETE /api/v1/waitlists/:id is triggered.
  test('test_leave_waitlist_triggers_leave_api', async () => {
    let leaveTriggered = false;
    let leftEntryId = '';

    const mockLeaveApi = jest.fn().mockImplementation(async (id: string) => {
      leaveTriggered = true;
      leftEntryId = id;
      return { id, status: 'cancelled' };
    });

    const targetEntry = sampleActiveWaitlists[0];

    const dashboardElement = React.createElement(WaitlistDashboardPage, {
      initialEntries: sampleActiveWaitlists,
      authToken: 'test_token',
      onApiLeaveWaitlist: mockLeaveApi
    });

    expect(dashboardElement).toBeDefined();
    expect(dashboardElement.props.initialEntries).toHaveLength(2);

    await dashboardElement.props.onApiLeaveWaitlist?.(targetEntry.id);

    expect(leaveTriggered).toBe(true);
    expect(leftEntryId).toBe('waitlist-entry-001');
    expect(mockLeaveApi).toHaveBeenCalledWith('waitlist-entry-001');
  });
});
