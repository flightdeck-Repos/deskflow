'use client';

import React, { useState } from 'react';
import { ConflictReviewDrawer, OccurrenceItem } from '../../../../components/bookings/ConflictReviewDrawer';

export interface ResourceOption {
  id: string;
  name: string;
  type: 'desk' | 'room';
  floor_id: string;
  floor_name?: string;
}

export interface RecurringPageProps {
  initialResources?: ResourceOption[];
  onApiValidate?: (params: any) => Promise<{
    total_occurrences: number;
    conflicts_count: number;
    occurrences: OccurrenceItem[];
  }>;
  onApiCreateSeries?: (params: any) => Promise<any>;
  authToken?: string | null;
}

const DAYS_OF_WEEK = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 7, label: 'Sun' }
];

export default function RecurringBookingPage({
  initialResources = [
    { id: 'desk-001', name: 'Desk A-101', type: 'desk', floor_id: 'floor-001', floor_name: 'Floor 1 (HQ)' },
    { id: 'desk-002', name: 'Desk A-102', type: 'desk', floor_id: 'floor-001', floor_name: 'Floor 1 (HQ)' },
    { id: 'room-001', name: 'Conference Alpha', type: 'room', floor_id: 'floor-001', floor_name: 'Floor 1 (HQ)' }
  ],
  onApiValidate,
  onApiCreateSeries,
  authToken
}: RecurringPageProps) {
  // Form state
  const [resourceType, setResourceType] = useState<'desk' | 'room'>('desk');
  const [selectedResourceId, setSelectedResourceId] = useState<string>(
    initialResources.find((r) => r.type === 'desk')?.id || ''
  );
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 5]); // Monday & Friday default
  const [startDate, setStartDate] = useState<string>('2026-05-01');
  const [endDate, setEndDate] = useState<string>('2026-05-29');
  const [startTime, setStartTime] = useState<string>('09:00');
  const [endTime, setEndTime] = useState<string>('17:00');

  // Conflict review drawer & validation state
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [occurrences, setOccurrences] = useState<OccurrenceItem[]>([]);
  const [conflictsCount, setConflictsCount] = useState<number>(0);
  const [skipConflicted, setSkipConflicted] = useState<boolean>(false);

  // Day toggle
  const toggleDay = (dayId: number) => {
    if (selectedDays.includes(dayId)) {
      setSelectedDays(selectedDays.filter((d) => d !== dayId));
    } else {
      setSelectedDays([...selectedDays, dayId].sort());
    }
  };

  // Calculate day difference between two dates
  const calculateDaysHorizon = (start: string, end: string): number => {
    const s = new Date(`${start}T00:00:00.000Z`);
    const e = new Date(`${end}T00:00:00.000Z`);
    const diffMs = e.getTime() - s.getTime();
    return Math.round(diffMs / (24 * 60 * 60 * 1000));
  };

  // Validate form client-side and trigger conflict check
  const handleValidateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSuccessMessage(null);

    // 1. Validate resource selection
    if (!selectedResourceId) {
      setValidationError('Please select a desk or meeting room.');
      return;
    }

    // 2. Validate days of week selection
    if (selectedDays.length === 0) {
      setValidationError('Please select at least one repeating day of the week.');
      return;
    }

    // 3. Validate start/end date order
    if (endDate < startDate) {
      setValidationError('End date must be on or after start date.');
      return;
    }

    // 4. Enforce 90-day maximum horizon boundary
    const horizonDays = calculateDaysHorizon(startDate, endDate);
    if (horizonDays > 90) {
      setValidationError(
        `Booking window exceeds 90-day limit (${horizonDays} days requested). Recurring reservations cannot extend beyond 90 days.`
      );
      return;
    }

    // 5. Operating hours check
    if (startTime >= endTime) {
      setValidationError('Start time must be strictly earlier than end time.');
      return;
    }

    try {
      setIsValidating(true);

      const payload = {
        resource_id: selectedResourceId,
        resource_type: resourceType,
        start_time_of_day: startTime,
        end_time_of_day: endTime,
        days_of_week: selectedDays,
        start_date: startDate,
        end_date: endDate
      };

      let result;
      if (onApiValidate) {
        result = await onApiValidate(payload);
      } else {
        const token = authToken || (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
        const res = await fetch('/api/v1/bookings/recurring/validate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to validate recurring schedule');
        }
        result = await res.json();
      }

      setOccurrences(result.occurrences || []);
      setConflictsCount(result.conflicts_count || 0);
      setSkipConflicted(false);
      setIsDrawerOpen(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Validation failed';
      setValidationError(msg);
    } finally {
      setIsValidating(false);
    }
  };

  // Submit and finalize recurring booking series
  const handleConfirmSeries = async () => {
    try {
      setIsSubmitting(true);
      setValidationError(null);

      const payload = {
        resource_id: selectedResourceId,
        resource_type: resourceType,
        start_time_of_day: startTime,
        end_time_of_day: endTime,
        days_of_week: selectedDays,
        start_date: startDate,
        end_date: endDate,
        skip_conflicts: skipConflicted
      };

      if (onApiCreateSeries) {
        await onApiCreateSeries(payload);
      } else {
        const token = authToken || (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
        const res = await fetch('/api/v1/bookings/recurring', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to book recurring series');
        }
      }

      setIsDrawerOpen(false);
      setSuccessMessage('Recurring reservation created successfully!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to finalize series';
      setValidationError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentResource = initialResources.find((r) => r.id === selectedResourceId);
  const filteredResources = initialResources.filter((r) => r.type === resourceType);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <header className="border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-400 uppercase tracking-wider mb-1">
            <span>DeskFlow Reservations</span>
            <span>•</span>
            <span>Recurring Schedule</span>
          </div>
          <h1 className="text-3xl font-extrabold text-white">Book Recurring Space</h1>
          <p className="text-sm text-slate-400 mt-1">
            Schedule repeating desk or room bookings up to a strict 90-day horizon with live conflict detection.
          </p>
        </header>

        {/* Feedback Banners */}
        {validationError && (
          <div
            role="alert"
            data-testid="recurring-error-banner"
            className="p-4 bg-red-950/80 border border-red-700 text-red-200 rounded-xl flex items-center justify-between"
          >
            <span>{validationError}</span>
            <button
              type="button"
              onClick={() => setValidationError(null)}
              className="text-xs uppercase font-bold text-red-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            data-testid="recurring-success-banner"
            className="p-4 bg-emerald-950/80 border border-emerald-600 text-emerald-200 rounded-xl"
          >
            {successMessage}
          </div>
        )}

        {/* Reservation Wizard Form */}
        <form
          onSubmit={handleValidateSchedule}
          data-testid="recurring-booking-form"
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 md:p-8 space-y-6 shadow-xl"
        >
          {/* Step 1: Resource Type and Resource Selection */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-xs flex items-center justify-center font-bold">
                1
              </span>
              Select Resource
            </h2>

            <div className="grid grid-cols-2 gap-3 max-w-sm">
              <button
                type="button"
                data-testid="resource-type-desk"
                onClick={() => {
                  setResourceType('desk');
                  const firstDesk = initialResources.find((r) => r.type === 'desk');
                  if (firstDesk) setSelectedResourceId(firstDesk.id);
                }}
                className={`py-2.5 px-4 rounded-xl text-sm font-semibold border transition-all ${
                  resourceType === 'desk'
                    ? 'bg-blue-600/20 border-blue-500 text-blue-300 shadow'
                    : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Workstation Desk
              </button>
              <button
                type="button"
                data-testid="resource-type-room"
                onClick={() => {
                  setResourceType('room');
                  const firstRoom = initialResources.find((r) => r.type === 'room');
                  if (firstRoom) setSelectedResourceId(firstRoom.id);
                }}
                className={`py-2.5 px-4 rounded-xl text-sm font-semibold border transition-all ${
                  resourceType === 'room'
                    ? 'bg-blue-600/20 border-blue-500 text-blue-300 shadow'
                    : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Meeting Room
              </button>
            </div>

            <div>
              <label htmlFor="resource-select" className="block text-xs font-semibold text-slate-400 mb-1.5">
                Specific {resourceType === 'desk' ? 'Desk' : 'Room'}
              </label>
              <select
                id="resource-select"
                data-testid="resource-select"
                value={selectedResourceId}
                onChange={(e) => setSelectedResourceId(e.target.value)}
                className="w-full md:w-96 bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {filteredResources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} {r.floor_name ? `• ${r.floor_name}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-6 space-y-4">
            {/* Step 2: Recurrence Days Picker */}
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-xs flex items-center justify-center font-bold">
                2
              </span>
              Repeating Days of Week
            </h2>

            <div className="flex flex-wrap gap-2" data-testid="days-of-week-picker">
              {DAYS_OF_WEEK.map((d) => {
                const isSelected = selectedDays.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    data-testid={`day-btn-${d.id}`}
                    onClick={() => toggleDay(d.id)}
                    className={`w-12 h-12 rounded-xl text-sm font-bold border transition-all ${
                      isSelected
                        ? 'bg-blue-600 border-blue-400 text-white shadow-lg shadow-blue-600/30'
                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-6 space-y-4">
            {/* Step 3: Date Range and 90-day Horizon */}
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-xs flex items-center justify-center font-bold">
                3
              </span>
              Date Range & Time Window
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="start-date-input" className="block text-xs font-semibold text-slate-400 mb-1.5">
                  Start Date
                </label>
                <input
                  id="start-date-input"
                  data-testid="start-date-input"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label htmlFor="end-date-input" className="block text-xs font-semibold text-slate-400 mb-1.5">
                  End Date (Max 90 days)
                </label>
                <input
                  id="end-date-input"
                  data-testid="end-date-input"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="start-time-input" className="block text-xs font-semibold text-slate-400 mb-1.5">
                  Start Time
                </label>
                <input
                  id="start-time-input"
                  data-testid="start-time-input"
                  type="time"
                  step="900"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label htmlFor="end-time-input" className="block text-xs font-semibold text-slate-400 mb-1.5">
                  End Time
                </label>
                <input
                  id="end-time-input"
                  data-testid="end-time-input"
                  type="time"
                  step="900"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            </div>
          </div>

          {/* Submission Bar */}
          <div className="border-t border-slate-800 pt-6 flex flex-col md:flex-row items-center justify-between gap-4">
            <span className="text-xs text-slate-400">
              Selected window: {calculateDaysHorizon(startDate, endDate)} days.
              Maximum allowable schedule span is 90 days.
            </span>

            <button
              type="submit"
              data-testid="validate-recurring-submit-btn"
              disabled={isValidating}
              className="w-full md:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold rounded-xl shadow-lg shadow-blue-600/30 transition-all flex items-center justify-center gap-2"
            >
              {isValidating ? 'Checking Availability...' : 'Review Schedule & Conflicts'}
            </button>
          </div>
        </form>

        {/* Live Conflict Review Drawer */}
        <ConflictReviewDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          occurrences={occurrences}
          conflictsCount={conflictsCount}
          skipConflicted={skipConflicted}
          onToggleSkipConflicted={setSkipConflicted}
          onConfirmSeries={handleConfirmSeries}
          onSelectAlternativeResource={() => {
            setIsDrawerOpen(false);
            const el = document.getElementById('resource-select');
            if (el) el.focus();
          }}
          isSubmitting={isSubmitting}
          resourceLabel={currentResource?.name || selectedResourceId}
        />
      </div>
    </div>
  );
}
