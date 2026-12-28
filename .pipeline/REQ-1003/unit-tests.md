## S1: Create database schema, constraints, and composite indices

- test_schema_migration_creates_bookings_and_recurring_series_tables_with_indexes

## S2: Implement conflict detection engine and single booking API

- test_detect_conflict_returns_true_for_overlapping_intervals_and_false_for_adjacent_intervals

## S3: Build recurrence rule expansion and dry-run validation API

- test_expand_weekly_recurrence_generates_correct_dates_and_enforces_90_day_limit

## S4: Build recurring series creation and cancellation endpoints

- test_cancel_booking_sets_status_cancelled_and_enforces_authorization

## S5: Build recurring reservation screen with conflict review drawer

- test_recurring_booking_form_validates_90_day_max_and_displays_conflict_drawer

## S6: Build reservation management screen for occurrence and series cancellations

- test_reservation_list_renders_cancel_actions_and_triggers_cancellation_modal
