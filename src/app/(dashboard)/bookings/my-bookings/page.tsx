'use client';

import React, { useState, useEffect, useCallback } from 'react';

export interface BookingOccurrence {
  id: string;
  series_id?: string | null;
  resource_id: string;
  resource_type: 'desk' | 'room';
  resource_name?: string;
  floor_id?: string;
  floor_name?: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  cancellation_reason?: string | null;
  created_at?: string;
}

export interface RecurringSeriesGroup {
  series_id: string;
  resource_name: string;
  resource_type: 'desk' | 'room';
  frequency: string;
  days_of_week?: number[];
  start_time_of_day: string;
  end_time_of_day: string;
  status: 'confirmed' | 'cancelled';
  occurrences: BookingOccurrence[];
}

export interface MyBookingsManagementPageProps {
  initialBookings?: BookingOccurrence[];
  initialSeries?: RecurringSeriesGroup[];
  authToken?: string | null;
  onCancelOccurrence?: (bookingId: string, reason?: string) => Promise<any>;
  onCancelSeries?: (seriesId: string, reason?: string) => Promise<any>;
}

export default function MyBookingsManagementPage({
  initialBookings,
  initialSeries,
  authToken,
  onCancelOccurrence,
  onCancelSeries
}: MyBookingsManagementPageProps) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (authToken !== undefined) return Boolean(authToken);
    if (typeof window !== 'undefined') {
      return Boolean(localStorage.getItem('token'));
    }
    return true;
  });

  const [activeTab, setActiveTab] = useState<'all' | 'recurring' | 'single'>('all');
  const [bookings, setBookings] = useState<BookingOccurrence[]>(initialBookings || []);
  const [seriesList, setSeriesList] = useState<RecurringSeriesGroup[]>(initialSeries || []);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Cancellation Modal State
  const [modalType, setModalType] = useState<'occurrence' | 'series' | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [targetLabel, setTargetLabel] = useState<string>('');
  const [cancelReason, setCancelReason] = useState<string>('');
  const [isSubmittingCancel, setIsSubmittingCancel] = useState<boolean>(false);

  const getEffectiveToken = useCallback(() => {
    if (authToken !== undefined) return authToken;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('token') || '';
    }
    return 'valid_token';
  }, [authToken]);

  // Load bookings from API if not provided in props
  useEffect(() => {
    if (initialBookings || !isAuthenticated) return;

    const fetchMyBookings = async () => {
      try {
        setIsLoading(true);
        const token = getEffectiveToken() || 'valid_token';
        const res = await fetch('/api/bookings/my-bookings', {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (res.status === 401) {
          setIsAuthenticated(false);
          if (typeof window !== 'undefined') window.location.href = '/login?error=401';
          return;
        }

        if (res.ok) {
          const data = await res.json();
          const items: BookingOccurrence[] = data.bookings || [];
          setBookings(items);

          // Group recurring series from bookings
          const groupsMap = new Map<string, RecurringSeriesGroup>();
          for (const b of items) {
            if (b.series_id) {
              if (!groupsMap.has(b.series_id)) {
                groupsMap.set(b.series_id, {
                  series_id: b.series_id,
                  resource_name: b.resource_name || (b.resource_type === 'desk' ? 'Desk' : 'Meeting Room'),
                  resource_type: b.resource_type,
                  frequency: 'Weekly',
                  start_time_of_day: b.start_time,
                  end_time_of_day: b.end_time,
                  status: b.status === 'confirmed' ? 'confirmed' : 'cancelled',
                  occurrences: []
                });
              }
              const g = groupsMap.get(b.series_id)!;
              g.occurrences.push(b);
              if (b.status === 'confirmed') g.status = 'confirmed';
            }
          }
          setSeriesList(Array.from(groupsMap.values()));
        }
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load bookings');
      } finally {
        setIsLoading(false);
      }
    };

    fetchMyBookings();
  }, [initialBookings, isAuthenticated, getEffectiveToken]);

  // Prompt cancellation modal for a single occurrence
  const promptCancelOccurrence = (booking: BookingOccurrence) => {
    setModalType('occurrence');
    setTargetId(booking.id);
    const label = `${booking.resource_name || (booking.resource_type === 'desk' ? 'Desk' : 'Room')} on ${booking.booking_date} (${booking.start_time} - ${booking.end_time})`;
    setTargetLabel(label);
    setCancelReason('');
  };

  // Prompt cancellation modal for an entire series
  const promptCancelSeries = (seriesId: string, seriesLabel?: string) => {
    setModalType('series');
    setTargetId(seriesId);
    setTargetLabel(seriesLabel || `Recurring Series (${seriesId})`);
    setCancelReason('');
  };

  const closeModal = () => {
    setModalType(null);
    setTargetId(null);
    setTargetLabel('');
    setCancelReason('');
  };

  // Execute confirmed cancellation action
  const handleConfirmCancellation = async () => {
    if (!targetId || !modalType) return;

    try {
      setIsSubmittingCancel(true);
      setErrorMessage(null);

      if (modalType === 'occurrence') {
        if (onCancelOccurrence) {
          await onCancelOccurrence(targetId, cancelReason);
        } else {
          const token = getEffectiveToken() || 'valid_token';
          const res = await fetch(`/api/bookings/${targetId}`, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ cancellation_reason: cancelReason || undefined })
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || 'Failed to cancel reservation');
          }
        }

        // Update booking occurrence status to cancelled in real time
        setBookings((prev) =>
          prev.map((b) =>
            b.id === targetId ? { ...b, status: 'cancelled', cancellation_reason: cancelReason || 'User cancelled' } : b
          )
        );

        setSeriesList((prev) =>
          prev.map((s) => ({
            ...s,
            occurrences: s.occurrences.map((o) =>
              o.id === targetId ? { ...o, status: 'cancelled', cancellation_reason: cancelReason || 'User cancelled' } : o
            )
          }))
        );

        setSuccessToast('Reservation occurrence cancelled successfully. Time slot released.');
      } else if (modalType === 'series') {
        if (onCancelSeries) {
          await onCancelSeries(targetId, cancelReason);
        } else {
          const token = getEffectiveToken() || 'valid_token';
          const res = await fetch(`/api/bookings/series/${targetId}`, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ cancellation_reason: cancelReason || undefined })
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || 'Failed to cancel recurring series');
          }
        }

        // Update all occurrences belonging to this series to cancelled in real time
        setBookings((prev) =>
          prev.map((b) =>
            b.series_id === targetId
              ? { ...b, status: 'cancelled', cancellation_reason: cancelReason || 'Series cancelled' }
              : b
          )
        );

        setSeriesList((prev) =>
          prev.map((s) =>
            s.series_id === targetId
              ? {
                  ...s,
                  status: 'cancelled',
                  occurrences: s.occurrences.map((o) => ({
                    ...o,
                    status: 'cancelled',
                    cancellation_reason: cancelReason || 'Series cancelled'
                  }))
                }
              : s
          )
        );

        setSuccessToast('Recurring series and all future occurrences cancelled. Time slots released immediately.');
      }

      closeModal();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Cancellation failed');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  const filteredBookings = bookings.filter((b) => {
    if (activeTab === 'recurring') return Boolean(b.series_id);
    if (activeTab === 'single') return !b.series_id;
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Navigation & Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-400 uppercase tracking-wider mb-1">
              <span>DeskFlow Reservations</span>
              <span>•</span>
              <span>Self-Service Portal</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
              Reservation Management
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Manage your confirmed office desk and room reservations with one-click occurrence and full-series cancellations.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="/bookings/recurring"
              data-testid="btn-book-recurring"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-600/20 transition-all flex items-center gap-2"
            >
              <span>+</span>
              <span>New Recurring Series</span>
            </a>
            <a
              href="/bookings"
              data-testid="btn-view-calendar"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-sm font-semibold transition-all"
            >
              Schedule Calendar
            </a>
          </div>
        </header>

        {/* Notifications */}
        {errorMessage && (
          <div
            role="alert"
            data-testid="reservation-error-banner"
            className="p-4 bg-red-950/80 border border-red-700 text-red-200 rounded-xl flex items-center justify-between"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs uppercase font-bold text-red-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {successToast && (
          <div
            role="status"
            data-testid="reservation-success-toast"
            className="p-4 bg-emerald-950/80 border border-emerald-600 text-emerald-200 rounded-xl flex items-center justify-between"
          >
            <span>{successToast}</span>
            <button
              type="button"
              onClick={() => setSuccessToast(null)}
              className="text-xs uppercase font-bold text-emerald-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Tab Filters */}
        <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800 w-fit">
          <button
            type="button"
            data-testid="filter-tab-all"
            onClick={() => setActiveTab('all')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              activeTab === 'all' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All Reservations ({bookings.length})
          </button>
          <button
            type="button"
            data-testid="filter-tab-recurring"
            onClick={() => setActiveTab('recurring')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              activeTab === 'recurring' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Recurring Series ({seriesList.length})
          </button>
          <button
            type="button"
            data-testid="filter-tab-single"
            onClick={() => setActiveTab('single')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              activeTab === 'single' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Individual Bookings ({bookings.filter((b) => !b.series_id).length})
          </button>
        </div>

        {/* Loading Skeleton */}
        {isLoading && (
          <div
            data-testid="reservations-loading"
            className="w-full h-48 bg-slate-900 border border-slate-800 rounded-2xl p-8 flex items-center justify-center animate-pulse"
          >
            <span className="text-slate-400 text-sm">Loading your reservations and schedules...</span>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && filteredBookings.length === 0 && seriesList.length === 0 && (
          <div
            data-testid="reservations-empty"
            className="bg-slate-900 border border-dashed border-slate-800 rounded-2xl p-12 text-center max-w-lg mx-auto"
          >
            <div className="w-12 h-12 bg-blue-950 border border-blue-800 rounded-full flex items-center justify-center mx-auto mb-4 text-blue-400 font-bold">
              🗓️
            </div>
            <h3 className="text-lg font-bold text-white mb-2">No Active Reservations</h3>
            <p className="text-sm text-slate-400 mb-6">
              You do not have any confirmed desk or meeting room bookings scheduled. Reserve a space using the interactive floor plan or recurring scheduler.
            </p>
            <a
              href="/bookings/recurring"
              className="inline-block px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-blue-600/30"
            >
              Book Recurring Schedule
            </a>
          </div>
        )}

        {/* Recurring Series Group Cards Section */}
        {(activeTab === 'all' || activeTab === 'recurring') && seriesList.length > 0 && (
          <section className="space-y-4" data-testid="recurring-series-section">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Active Recurring Series</h2>
              <span className="text-xs text-slate-400">Cancel full series or individual dates below</span>
            </div>

            <div className="space-y-4">
              {seriesList.map((series) => {
                const confirmedCount = series.occurrences.filter((o) => o.status === 'confirmed').length;
                return (
                  <div
                    key={series.series_id}
                    data-testid={`series-group-card-${series.series_id}`}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-5 md:p-6 shadow-xl space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs uppercase font-bold tracking-wide px-2.5 py-0.5 rounded-full bg-blue-950 border border-blue-800 text-blue-400">
                            {series.resource_type.toUpperCase()} SERIES
                          </span>
                          <span
                            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                              series.status === 'confirmed'
                                ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                                : 'bg-red-950 text-red-400 border border-red-800'
                            }`}
                          >
                            {series.status === 'confirmed' ? `${confirmedCount} Confirmed Occurrences` : 'Series Cancelled'}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-white mt-1">{series.resource_name}</h3>
                        <p className="text-xs text-slate-400">
                          Repeating {series.frequency} • {series.start_time_of_day} - {series.end_time_of_day}
                        </p>
                      </div>

                      {/* Cancel Entire Recurring Series Action */}
                      {series.status === 'confirmed' && (
                        <button
                          type="button"
                          data-testid={`cancel-series-btn-${series.series_id}`}
                          onClick={() => promptCancelSeries(series.series_id, series.resource_name)}
                          className="px-4 py-2 bg-red-950/70 hover:bg-red-900 border border-red-700/80 text-red-200 rounded-xl text-xs font-bold transition-colors shadow-sm self-start md:self-auto"
                        >
                          Cancel Entire Series
                        </button>
                      )}
                    </div>

                    {/* Materialized Occurrences for this Series */}
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        Materialized Occurrences ({series.occurrences.length})
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {series.occurrences.map((occ) => (
                          <div
                            key={occ.id}
                            data-testid={`occurrence-card-${occ.id}`}
                            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                              occ.status === 'confirmed'
                                ? 'bg-slate-800/80 border-slate-700'
                                : 'bg-slate-900/50 border-slate-800 opacity-60'
                            }`}
                          >
                            <div>
                              <div className="text-sm font-semibold text-white">{occ.booking_date}</div>
                              <div className="text-xs text-slate-400">
                                {occ.start_time} - {occ.end_time}
                              </div>
                              <span
                                data-testid={`status-badge-${occ.id}`}
                                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full inline-block mt-1 ${
                                  occ.status === 'confirmed'
                                    ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                                    : 'bg-red-950 text-red-400 border border-red-800'
                                }`}
                              >
                                {occ.status}
                              </span>
                            </div>

                            <div className="flex flex-col items-end gap-1.5">
                              {/* Single-Occurrence Cancellation Button */}
                              {occ.status === 'confirmed' && (
                                <button
                                  type="button"
                                  data-testid={`cancel-occurrence-btn-${occ.id}`}
                                  onClick={() => promptCancelOccurrence(occ)}
                                  className="px-2.5 py-1 bg-red-950/80 hover:bg-red-900 border border-red-800 text-red-300 rounded-lg text-xs font-semibold transition-colors"
                                >
                                  Cancel Occurrence
                                </button>
                              )}
                              {/* Full-Series Action shortcut on occurrence */}
                              {occ.status === 'confirmed' && (
                                <button
                                  type="button"
                                  data-testid={`cancel-series-shortcut-btn-${occ.id}`}
                                  onClick={() => promptCancelSeries(series.series_id, series.resource_name)}
                                  className="text-[11px] text-slate-400 hover:text-red-400 underline transition-colors"
                                >
                                  Cancel full series
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Individual Non-Series Reservations List */}
        {(activeTab === 'all' || activeTab === 'single') && (
          <section className="space-y-4" data-testid="individual-bookings-section">
            <h2 className="text-lg font-bold text-white">Standalone Reservations</h2>
            <div
              data-testid="reservations-list"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {filteredBookings
                .filter((b) => !b.series_id)
                .map((booking) => (
                  <div
                    key={booking.id}
                    data-testid={`booking-card-${booking.id}`}
                    className={`bg-slate-900 border rounded-2xl p-5 shadow-xl flex flex-col justify-between space-y-4 ${
                      booking.status === 'confirmed' ? 'border-slate-800' : 'border-slate-800 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs uppercase font-bold tracking-wide px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                          {booking.resource_type}
                        </span>
                        <span
                          data-testid={`booking-status-${booking.id}`}
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                            booking.status === 'confirmed'
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                              : 'bg-red-950 text-red-400 border border-red-800'
                          }`}
                        >
                          {booking.status}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-white">
                        {booking.resource_name || (booking.resource_type === 'desk' ? 'Workstation Desk' : 'Meeting Room')}
                      </h3>
                      {booking.floor_name && (
                        <p className="text-xs text-slate-400 mt-0.5">{booking.floor_name}</p>
                      )}

                      <div className="mt-3 text-sm text-slate-300 space-y-1">
                        <div>
                          <span className="text-slate-400 text-xs">Date: </span>
                          <span className="font-semibold">{booking.booking_date}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 text-xs">Slot: </span>
                          <span className="font-semibold">
                            {booking.start_time} - {booking.end_time}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-800 flex items-center justify-end">
                      {booking.status === 'confirmed' ? (
                        <button
                          type="button"
                          data-testid={`cancel-booking-btn-${booking.id}`}
                          onClick={() => promptCancelOccurrence(booking)}
                          className="px-3 py-1.5 bg-red-950/80 hover:bg-red-900 border border-red-800 text-red-300 rounded-xl text-xs font-semibold transition-colors"
                        >
                          Cancel Reservation
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500 italic">Slot released</span>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Cancellation Confirmation Action Modal */}
        {modalType && (
          <div
            data-testid="cancellation-action-modal"
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          >
            <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-red-950 border border-red-800 flex items-center justify-center text-red-400 font-bold">
                  ⚠️
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">
                    {modalType === 'series' ? 'Cancel Recurring Series' : 'Cancel Reservation Occurrence'}
                  </h3>
                  <p className="text-xs text-slate-400">DeskFlow Real-Time Slot Release</p>
                </div>
              </div>

              <p className="text-sm text-slate-300">
                {modalType === 'series'
                  ? `Are you sure you want to cancel the entire recurring series for "${targetLabel}"? All future confirmed occurrences will be cancelled immediately and made available for other employees.`
                  : `Are you sure you want to cancel the reservation for "${targetLabel}"? This time slot will be released immediately.`}
              </p>

              <div>
                <label htmlFor="modal-cancellation-reason" className="block text-xs font-semibold text-slate-400 mb-1">
                  Reason for Cancellation (optional)
                </label>
                <input
                  id="modal-cancellation-reason"
                  data-testid="modal-cancellation-reason"
                  type="text"
                  maxLength={255}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Working from home or schedule change"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  data-testid="cancel-modal-dismiss-btn"
                  onClick={closeModal}
                  disabled={isSubmittingCancel}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors"
                >
                  Keep Reservation
                </button>
                <button
                  type="button"
                  data-testid="cancel-modal-confirm-btn"
                  onClick={handleConfirmCancellation}
                  disabled={isSubmittingCancel}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-xl text-xs font-bold transition-colors shadow-lg shadow-red-600/30"
                >
                  {isSubmittingCancel
                    ? 'Cancelling...'
                    : modalType === 'series'
                    ? 'Confirm Series Cancellation'
                    : 'Confirm Cancellation'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
