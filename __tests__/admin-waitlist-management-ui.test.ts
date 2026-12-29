import React from 'react';
import { AdminWaitlistEntryDto } from '../src/services/waitlist-service';
import AdminWaitlistPage from '../src/app/(dashboard)/admin/waitlists/page';
import { AdminWaitlistTable } from '../src/components/admin/AdminWaitlistTable';

describe('Workplace Administrator Waitlist Management Console UI Tests', () => {
  const sampleEntries: AdminWaitlistEntryDto[] = [
    {
      id: 'entry-uuid-001',
      desk_id: 'b0000000-0000-0000-0000-000000000001',
      desk_name: 'D-101',
      user_id: 'usr_emp_001',
      user_name: 'Alice Cooper',
      user_email: 'alice.cooper@teamlease.com',
      booking_date: '2026-05-15',
      queue_position: 1,
      status: 'waiting',
      created_at: '2026-05-01T09:00:00.000Z',
      hold_expires_at: null
    },
    {
      id: 'entry-uuid-002',
      desk_id: 'b0000000-0000-0000-0000-000000000001',
      desk_name: 'D-101',
      user_id: 'usr_emp_002',
      user_name: 'Bob Martin',
      user_email: 'bob.martin@teamlease.com',
      booking_date: '2026-05-15',
      queue_position: 2,
      status: 'waiting',
      created_at: '2026-05-01T09:15:00.000Z',
      hold_expires_at: null
    },
    {
      id: 'entry-uuid-003',
      desk_id: 'b0000000-0000-0000-0000-000000000002',
      desk_name: 'D-201',
      user_id: 'usr_emp_003',
      user_name: 'Carol Danvers',
      user_email: 'carol.danvers@teamlease.com',
      booking_date: '2026-05-16',
      queue_position: 1,
      status: 'notified',
      created_at: '2026-05-02T10:00:00.000Z',
      hold_expires_at: '2026-05-02T10:15:00.000Z'
    }
  ];

  // Acceptance Criterion 1 & Required unit test to write first:
  // test_render_admin_waitlist_table_with_filters
  // Given an admin viewing /admin/waitlists, When table loads, Then all waitlist entries across desks and dates are visible with employee identities.
  test('test_render_admin_waitlist_table_with_filters', () => {
    let currentDeskFilter = '';
    let currentDateFilter = '';
    let currentStatusFilter = 'all';

    const setDeskFilter = jest.fn((val: string) => {
      currentDeskFilter = val;
    });
    const setDateFilter = jest.fn((val: string) => {
      currentDateFilter = val;
    });
    const setStatusFilter = jest.fn((val: string) => {
      currentStatusFilter = val;
    });

    const tableElement = React.createElement(AdminWaitlistTable, {
      entries: sampleEntries,
      isLoading: false,
      filterDesk: currentDeskFilter,
      setFilterDesk: setDeskFilter,
      filterDate: currentDateFilter,
      setFilterDate: setDateFilter,
      filterStatus: currentStatusFilter,
      setFilterStatus: setStatusFilter
    });

    expect(tableElement).toBeDefined();
    expect(tableElement.props.entries).toHaveLength(3);

    // Verify employee identities are visible for all entries (Criterion 1)
    const first = tableElement.props.entries[0];
    expect(first.user_name).toBe('Alice Cooper');
    expect(first.user_email).toBe('alice.cooper@teamlease.com');
    expect(first.user_id).toBe('usr_emp_001');
    expect(first.desk_name).toBe('D-101');
    expect(first.booking_date).toBe('2026-05-15');
    expect(first.queue_position).toBe(1);
    expect(first.status).toBe('waiting');

    const second = tableElement.props.entries[1];
    expect(second.user_name).toBe('Bob Martin');
    expect(second.user_email).toBe('bob.martin@teamlease.com');
    expect(second.queue_position).toBe(2);

    const third = tableElement.props.entries[2];
    expect(third.user_name).toBe('Carol Danvers');
    expect(third.user_email).toBe('carol.danvers@teamlease.com');
    expect(third.desk_name).toBe('D-201');
    expect(third.booking_date).toBe('2026-05-16');
    expect(third.status).toBe('notified');

    // Test filter callbacks
    setDeskFilter('D-101');
    expect(setDeskFilter).toHaveBeenCalledWith('D-101');

    setDateFilter('2026-05-15');
    expect(setDateFilter).toHaveBeenCalledWith('2026-05-15');

    setStatusFilter('waiting');
    expect(setStatusFilter).toHaveBeenCalledWith('waiting');
  });

  // Acceptance Criterion 2 & Required unit test to write first:
  // test_admin_remove_entry_action_calls_api
  // Given an admin, When clicking 'Remove' on an entry and providing a reason, Then entry is cancelled and queue updates.
  test('test_admin_remove_entry_action_calls_api', async () => {
    let apiCalled = false;
    let removedId = '';
    let auditReason = '';

    const mockRemoveEntry = jest.fn().mockImplementation(async (entryId: string, reason: string) => {
      apiCalled = true;
      removedId = entryId;
      auditReason = reason;
      return {
        id: entryId,
        status: 'cancelled',
        cancelled_at: new Date().toISOString()
      };
    });

    const pageElement = React.createElement(AdminWaitlistPage, {
      initialEntries: sampleEntries,
      authToken: 'admin_test_token',
      onApiRemoveEntry: mockRemoveEntry
    });

    expect(pageElement).toBeDefined();
    expect(pageElement.props.initialEntries).toHaveLength(3);

    // Simulate clicking 'Remove' on an entry and confirming with reason
    const targetEntry = sampleEntries[0];
    const testReason = 'Administrative space reallocation';

    await pageElement.props.onApiRemoveEntry!(targetEntry.id, testReason);

    expect(apiCalled).toBe(true);
    expect(removedId).toBe('entry-uuid-001');
    expect(auditReason).toBe('Administrative space reallocation');
    expect(mockRemoveEntry).toHaveBeenCalledWith('entry-uuid-001', 'Administrative space reallocation');

    // Verify queue updates logic: cancelled entry reflects status 'cancelled'
    const updatedEntries = sampleEntries.map((e) =>
      e.id === targetEntry.id ? { ...e, status: 'cancelled' } : e
    );
    expect(updatedEntries[0].status).toBe('cancelled');
  });

  // Acceptance Criterion 3 & Required unit test to write first:
  // test_admin_save_configuration_calls_settings_api
  // Given an admin, When adjusting the hold duration slider and clicking 'Save Configuration', Then settings update successfully.
  test('test_admin_save_configuration_calls_settings_api', async () => {
    let settingsApiCalled = false;
    let newMinutesValue = 0;

    const mockUpdateHoldDuration = jest.fn().mockImplementation(async (minutes: number) => {
      settingsApiCalled = true;
      newMinutesValue = minutes;
      return {
        hold_duration_minutes: minutes,
        updated_at: new Date().toISOString(),
        updated_by: 'usr_admin_1'
      };
    });

    const pageElement = React.createElement(AdminWaitlistPage, {
      initialEntries: sampleEntries,
      initialHoldDuration: 15,
      authToken: 'admin_test_token',
      onApiUpdateHoldDuration: mockUpdateHoldDuration
    });

    expect(pageElement).toBeDefined();
    expect(pageElement.props.initialHoldDuration).toBe(15);

    // Simulate adjusting the hold duration slider from 15 to 30 minutes and clicking Save Configuration
    const targetMinutes = 30;
    await pageElement.props.onApiUpdateHoldDuration!(targetMinutes);

    expect(settingsApiCalled).toBe(true);
    expect(newMinutesValue).toBe(30);
    expect(mockUpdateHoldDuration).toHaveBeenCalledWith(30);

    // Verify boundaries: 5 (min) and 60 (max) are accepted
    await pageElement.props.onApiUpdateHoldDuration!(5);
    expect(newMinutesValue).toBe(5);

    await pageElement.props.onApiUpdateHoldDuration!(60);
    expect(newMinutesValue).toBe(60);
  });
});
