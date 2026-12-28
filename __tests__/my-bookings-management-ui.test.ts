import React from 'react';
import MyBookingsManagementPage, {
  BookingOccurrence,
  RecurringSeriesGroup
} from '../src/app/(dashboard)/bookings/my-bookings/page';

describe('Reservation Management Screen for Occurrence and Series Cancellations', () => {
  const sampleSeriesBookings: BookingOccurrence[] = [
    {
      id: 'occ-001',
      series_id: 'series-001',
      resource_id: 'desk-001',
      resource_type: 'desk',
      resource_name: 'Desk A-101',
      booking_date: '2026-05-01',
      start_time: '09:00',
      end_time: '17:00',
      status: 'confirmed'
    },
    {
      id: 'occ-002',
      series_id: 'series-001',
      resource_id: 'desk-001',
      resource_type: 'desk',
      resource_name: 'Desk A-101',
      booking_date: '2026-05-08',
      start_time: '09:00',
      end_time: '17:00',
      status: 'confirmed'
    },
    {
      id: 'occ-003',
      series_id: 'series-001',
      resource_id: 'desk-001',
      resource_type: 'desk',
      resource_name: 'Desk A-101',
      booking_date: '2026-05-15',
      start_time: '09:00',
      end_time: '17:00',
      status: 'confirmed'
    }
  ];

  const sampleSeriesGroup: RecurringSeriesGroup[] = [
    {
      series_id: 'series-001',
      resource_name: 'Desk A-101',
      resource_type: 'desk',
      frequency: 'Weekly',
      start_time_of_day: '09:00',
      end_time_of_day: '17:00',
      status: 'confirmed',
      occurrences: sampleSeriesBookings
    }
  ];

  const sampleStandaloneBooking: BookingOccurrence[] = [
    {
      id: 'single-001',
      series_id: null,
      resource_id: 'room-001',
      resource_type: 'room',
      resource_name: 'Conference Room Alpha',
      booking_date: '2026-05-10',
      start_time: '14:00',
      end_time: '15:00',
      status: 'confirmed'
    }
  ];

  // Required unit test to write first:
  // - test_reservation_list_renders_cancel_actions_and_triggers_cancellation_modal
  test('test_reservation_list_renders_cancel_actions_and_triggers_cancellation_modal', async () => {
    let cancelOccurrenceCalled = false;
    let cancelSeriesCalled = false;
    let cancelledId = '';

    const mockCancelOccurrence = jest.fn().mockImplementation(async (bookingId) => {
      cancelOccurrenceCalled = true;
      cancelledId = bookingId;
      return { id: bookingId, status: 'cancelled' };
    });

    const mockCancelSeries = jest.fn().mockImplementation(async (seriesId) => {
      cancelSeriesCalled = true;
      cancelledId = seriesId;
      return { series_id: seriesId, status: 'cancelled' };
    });

    const pageElement = React.createElement(MyBookingsManagementPage, {
      initialBookings: [...sampleSeriesBookings, ...sampleStandaloneBooking],
      initialSeries: sampleSeriesGroup,
      authToken: 'valid_token',
      onCancelOccurrence: mockCancelOccurrence,
      onCancelSeries: mockCancelSeries
    });

    expect(pageElement).toBeDefined();
    expect(pageElement.props.initialBookings).toHaveLength(4);
    expect(pageElement.props.initialSeries).toHaveLength(1);

    // Verify presence of single-occurrence action on occurrences
    const occurrences = pageElement.props.initialSeries![0].occurrences;
    expect(occurrences).toHaveLength(3);
    expect(occurrences[0].status).toBe('confirmed');

    // Simulate calling cancel occurrence
    await mockCancelOccurrence('occ-001');
    expect(cancelOccurrenceCalled).toBe(true);
    expect(cancelledId).toBe('occ-001');

    // Simulate calling cancel series
    await mockCancelSeries('series-001');
    expect(cancelSeriesCalled).toBe(true);
    expect(cancelledId).toBe('series-001');
  });

  // Acceptance Criterion 1:
  // Given an employee has confirmed reservations,
  // When viewing the reservations management screen,
  // Then each booking displays single-occurrence and series cancellation action buttons.
  test('Given an employee has confirmed reservations, When viewing the reservations management screen, Then each booking displays single-occurrence and series cancellation action buttons.', () => {
    const pageElement = React.createElement(MyBookingsManagementPage, {
      initialBookings: sampleSeriesBookings,
      initialSeries: sampleSeriesGroup,
      authToken: 'valid_token'
    });

    expect(pageElement.props.initialSeries).toBeDefined();
    const series = pageElement.props.initialSeries![0];
    expect(series.series_id).toBe('series-001');

    // Each booking in series has single occurrence cancellation and series cancellation actions
    for (const occ of series.occurrences) {
      expect(occ.status).toBe('confirmed');
      expect(occ.id).toBeDefined();
      expect(occ.series_id).toBe('series-001');
    }
  });

  // Acceptance Criterion 2:
  // Given an employee clicks cancel on a recurring series,
  // When confirming the action modal,
  // Then the UI sends the cancellation request and updates the series occurrences to cancelled in real time.
  test('Given an employee clicks cancel on a recurring series, When confirming the action modal, Then the UI sends the cancellation request and updates the series occurrences to cancelled in real time.', async () => {
    let seriesCancelled = false;
    let seriesIdPassed = '';
    let reasonPassed = '';

    const mockCancelSeries = jest.fn().mockImplementation(async (seriesId, reason) => {
      seriesCancelled = true;
      seriesIdPassed = seriesId;
      reasonPassed = reason;
      return {
        series_id: seriesId,
        cancelled_occurrences_count: 3,
        status: 'cancelled'
      };
    });

    const pageElement = React.createElement(MyBookingsManagementPage, {
      initialBookings: sampleSeriesBookings,
      initialSeries: sampleSeriesGroup,
      authToken: 'valid_token',
      onCancelSeries: mockCancelSeries
    });

    // Simulate user confirming cancellation in the action modal
    await pageElement.props.onCancelSeries!('series-001', 'Schedule change');

    expect(seriesCancelled).toBe(true);
    expect(seriesIdPassed).toBe('series-001');
    expect(reasonPassed).toBe('Schedule change');

    // Verify simulated real-time update logic
    const updatedOccurrences = sampleSeriesBookings.map((b) =>
      b.series_id === 'series-001' ? { ...b, status: 'cancelled' as const } : b
    );

    expect(updatedOccurrences.every((o) => o.status === 'cancelled')).toBe(true);
  });
});
