## S1: Create waitlist database schema, indexes, and settings repository

- test_waitlist_schema_migration_creates_tables_and_indexes
- test_waitlist_settings_rejects_out_of_range_hold_duration

## S2: Implement waitlist enqueue and personal management endpoints

- test_enqueue_waitlist_success_and_fifo_position
- test_enqueue_waitlist_rejects_duplicates_with_409
- test_enqueue_waitlist_rejects_self_booking_with_400
- test_delete_waitlist_entry_by_owner

## S3: Build workplace administrator waitlist oversight and configuration APIs

- test_admin_waitlists_endpoint_requires_admin_role
- test_admin_waitlists_returns_all_queues_with_identities
- test_update_waitlist_settings_success_and_range_validation

## S4: Implement desk cancellation listener, hold window cascade, and claim API

- test_cancellation_listener_notifies_first_in_queue
- test_claim_desk_within_hold_window_succeeds
- test_claim_desk_after_expiration_returns_410
- test_worker_cascades_to_next_candidate_on_expiry

## S5: Build workplace administrator waitlist management console

- test_render_admin_waitlist_table_with_filters
- test_admin_remove_entry_action_calls_api
- test_admin_save_configuration_calls_settings_api

## S6: Build responsive employee booking waitlist and personal queue views

- test_render_join_waitlist_button_on_booked_desk
- test_render_active_waitlist_card_with_countdown_timer
- test_leave_waitlist_triggers_leave_api
