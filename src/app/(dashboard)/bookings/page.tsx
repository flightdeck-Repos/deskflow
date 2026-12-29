'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { DatePickerBar } from '../../../components/calendar/DatePickerBar';
import { ScheduleGrid, SpaceRow } from '../../../components/calendar/ScheduleGrid';
import { BookingCard } from '../../../components/calendar/BookingCard';

export interface MyBookingItem {
  booking_id: string;
  resource_type: 'desk' | 'room';
  space_label: string;
  floor_name: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  can_cancel: boolean;
}

export interface AdminBookingItem {
  booking_id: string;
  user_id: string;
  booker_name?: string;
  resource_type: 'desk' | 'room';
  resource_id: string;
  space_label: string;
  floor_id: string;
  floor_name: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  cancellation_reason?: string | null;
  created_at: string;
}

export interface BookedDeskCardItem {
  id: string;
  desk_id: string;
  space_label: string;
  floor_name: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'booked';
  waitlist_count: number;
}

export interface BookingsPageProps {
  initialDate?: string;
  initialFloorId?: string;
  initialSpaces?: SpaceRow[];
  initialMyBookings?: MyBookingItem[];
  initialAdminBookings?: AdminBookingItem[];
  initialBookedDesks?: BookedDeskCardItem[];
  userRole?: 'employee' | 'workplace_manager';
  authToken?: string | null;
  onApiCancel?: (bookingId: string, reason?: string) => Promise<any>;
  onApiJoinWaitlist?: (deskId: string, bookingDate: string) => Promise<any>;
}

export default function BookingsPage({
  initialDate = '2026-04-15',
  initialFloorId = 'floor-001',
  initialSpaces,
  initialMyBookings,
  initialAdminBookings,
  initialBookedDesks,
  userRole = 'employee',
  authToken,
  onApiCancel,
  onApiJoinWaitlist
}: BookingsPageProps) {
  // Session authentication guard
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (authToken !== undefined) {
      return Boolean(authToken);
    }
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('token');
      return Boolean(stored);
    }
    return true;
  });

  const [activeTab, setActiveTab] = useState<'schedule' | 'my-bookings' | 'admin' | 'booked-desks'>(
    initialBookedDesks ? 'booked-desks' : 'schedule'
  );

  // Selected date and floor
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [selectedFloorId, setSelectedFloorId] = useState<string>(initialFloorId);
  const [floors, setFloors] = useState<Array<{ id: string; name: string }>>([
    { id: 'floor-001', name: 'Floor 1 (HQ)' }
  ]);

  // Calendar Schedule Data
  const [spaces, setSpaces] = useState<SpaceRow[]>(initialSpaces || []);
  const [isGridLoading, setIsGridLoading] = useState<boolean>(false);

  // My Bookings
  const [myBookings, setMyBookings] = useState<MyBookingItem[]>(initialMyBookings || []);
  const [isMyBookingsLoading, setIsMyBookingsLoading] = useState<boolean>(false);

  // Admin Bookings
  const [adminBookings, setAdminBookings] = useState<AdminBookingItem[]>(initialAdminBookings || []);

  // Booked Desks for Waitlist
  const [bookedDesks, setBookedDesks] = useState<BookedDeskCardItem[]>(initialBookedDesks || []);

  // Cancellation Modal state
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [isCancelling, setIsCancelling] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Request counter to avoid race condition glitches when switching dates rapidly
  const latestDateRequestRef = useRef<number>(0);

  // Verify authentication on client mount and redirect if unauthenticated
  useEffect(() => {
    if (authToken !== undefined) {
      if (!authToken) {
        setIsAuthenticated(false);
        if (typeof window !== 'undefined') {
          window.location.href = '/login?error=401';
        }
      }
      return;
    }

    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('token');
      if (!token) {
        setIsAuthenticated(false);
        window.location.href = '/login?error=401';
      } else {
        setIsAuthenticated(true);
      }
    }
  }, [authToken]);

  const getEffectiveToken = useCallback(() => {
    if (authToken !== undefined) return authToken || '';
    if (typeof window !== 'undefined') {
      return localStorage.getItem('token') || '';
    }
    return '';
  }, [authToken]);

  // Load floors on mount
  useEffect(() => {
    if (!isAuthenticated) return;

    const fetchFloors = async () => {
      try {
        const token = getEffectiveToken();
        if (!token) return;
        const res = await fetch('/api/v1/floors', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.status === 401) {
          setIsAuthenticated(false);
          if (typeof window !== 'undefined') window.location.href = '/login?error=401';
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            setFloors(data.map((f: any) => ({ id: f.id, name: `${f.name} (${f.building_name})` })));
          }
        }
      } catch {
        // Fallback to initial floor state
      }
    };
    fetchFloors();
  }, [isAuthenticated, getEffectiveToken]);

  // Load Schedule Grid data for the chosen date and floor
  const loadScheduleData = useCallback(async (date: string, floorId: string) => {
    if (initialSpaces && initialSpaces.length > 0) return;

    const requestId = ++latestDateRequestRef.current;
    setIsGridLoading(true);

    try {
      const token = getEffectiveToken();
      if (!token) return;
      const res = await fetch(
        `/api/v1/floors/${floorId}/availability?date=${date}&start_time=08:00&end_time=20:00`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.status === 401) {
        setIsAuthenticated(false);
        if (typeof window !== 'undefined') window.location.href = '/login?error=401';
        return;
      }

      if (!res.ok) throw new Error('Failed to load space availability');
      const data = await res.json();

      if (requestId === latestDateRequestRef.current) {
        const newSpaces: SpaceRow[] = (data.spaces || []).map((s: any) => {
          const slots: Record<string, 'available' | 'booked'> = {};
          for (let h = 8; h < 20; h++) {
            const hourStr = `${String(h).padStart(2, '0')}:00`;
            slots[hourStr] = s.status;
          }
          return {
            id: s.resource_id,
            code: s.resource_id.slice(0, 8),
            type: s.resource_type,
            slots,
            bookerNames: s.booker_display_name ? { '08:00': s.booker_display_name } : undefined
          };
        });
        setSpaces(newSpaces);
      }
    } catch (err: unknown) {
      if (requestId === latestDateRequestRef.current) {
        setErrorMessage(err instanceof Error ? err.message : 'Error loading schedule');
      }
    } finally {
      if (requestId === latestDateRequestRef.current) {
        setIsGridLoading(false);
      }
    }
  }, [initialSpaces, getEffectiveToken]);

  // Date change handler with race condition prevention
  const handleDateChange = (newDate: string) => {
    setSelectedDate(newDate);
    loadScheduleData(newDate, selectedFloorId);
  };

  const handleFloorChange = (newFloorId: string) => {
    setSelectedFloorId(newFloorId);
    loadScheduleData(selectedDate, newFloorId);
  };

  // Fetch My Bookings
  const loadMyBookings = useCallback(async () => {
    if (initialMyBookings) return;
    try {
      setIsMyBookingsLoading(true);
      const token = getEffectiveToken();
      if (!token) return;
      const res = await fetch('/api/v1/bookings/my?limit=50&offset=0', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        if (typeof window !== 'undefined') window.location.href = '/login?error=401';
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data.bookings || [];
        setMyBookings(list);
      }
    } catch {
      setErrorMessage('Failed to load your reservations');
    } finally {
      setIsMyBookingsLoading(false);
    }
  }, [initialMyBookings, getEffectiveToken]);

  // Fetch Admin All Bookings
  const loadAdminBookings = useCallback(async () => {
    if (initialAdminBookings || userRole !== 'workplace_manager') return;
    try {
      const token = getEffectiveToken();
      if (!token) return;
      const res = await fetch('/api/v1/bookings?limit=50&offset=0', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        if (typeof window !== 'undefined') window.location.href = '/login?error=401';
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data.bookings || [];
        setAdminBookings(list);
      }
    } catch {
      setErrorMessage('Failed to load workplace reservations');
    }
  }, [initialAdminBookings, userRole, getEffectiveToken]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeTab === 'schedule') {
      loadScheduleData(selectedDate, selectedFloorId);
    } else if (activeTab === 'my-bookings') {
      loadMyBookings();
    } else if (activeTab === 'admin') {
      loadAdminBookings();
    }
  }, [isAuthenticated, activeTab, loadScheduleData, loadMyBookings, loadAdminBookings, selectedDate, selectedFloorId]);

  // Handle Join Waitlist CTA
  const handleJoinWaitlist = async (deskId: string, bookingDate: string) => {
    try {
      setErrorMessage(null);
      if (onApiJoinWaitlist) {
        await onApiJoinWaitlist(deskId, bookingDate);
      } else {
        const token = getEffectiveToken();
        const res = await fetch('/api/v1/waitlists', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ desk_id: deskId, booking_date: bookingDate })
        });
        if (res.status === 401) {
          setIsAuthenticated(false);
          if (typeof window !== 'undefined') window.location.href = '/login?error=401';
          return;
        }
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Failed to join waitlist');
        }
      }
      setSuccessMessage('Successfully joined the waitlist for this desk!');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to join waitlist');
    }
  };

  // Cancellation prompt triggers
  const promptCancelBooking = (bookingId: string) => {
    setPendingCancelId(bookingId);
    setCancelReason('');
  };

  // Execute cancellation upon confirmation
  const handleConfirmCancellation = async () => {
    if (!pendingCancelId) return;

    try {
      setIsCancelling(true);
      setErrorMessage(null);

      if (onApiCancel) {
        await onApiCancel(pendingCancelId, cancelReason);
      } else {
        const token = getEffectiveToken();
        const res = await fetch(`/api/v1/bookings/${pendingCancelId}`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ cancellation_reason: cancelReason || undefined })
        });

        if (res.status === 401) {
          setIsAuthenticated(false);
          if (typeof window !== 'undefined') window.location.href = '/login?error=401';
          return;
        }

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to cancel reservation');
        }
      }

      setMyBookings((prev) => prev.filter((b) => b.booking_id !== pendingCancelId));
      setAdminBookings((prev) =>
        prev.map((b) =>
          b.booking_id === pendingCancelId
            ? { ...b, status: 'cancelled', cancellation_reason: cancelReason || 'Cancelled by manager' }
            : b
        )
      );

      setPendingCancelId(null);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Cancellation failed');
    } finally {
      setIsCancelling(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div data-testid="unauthenticated-guard" className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-center text-slate-100">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
          <div className="w-12 h-12 bg-red-950/80 border border-red-800 rounded-full flex items-center justify-center mx-auto mb-4 text-red-400 font-bold text-xl">
            !
          </div>
          <h2 className="text-xl font-extrabold text-white mb-2">401 - Unauthorized Access</h2>
          <p className="text-sm text-slate-400 mb-6">
            An active authenticated session is required to view office schedule and booking management. Redirecting to sign in...
          </p>
          <a
            href="/login"
            className="inline-block w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-semibold transition-colors"
          >
            Go to Sign In
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
              Booking Calendar & Management
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              View hourly schedules (08:00 to 20:00), manage your reservations, and perform workplace administration.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto">
            <a
              href="/waitlist"
              data-testid="link-waitlist-dashboard"
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-amber-600/20 transition-all flex items-center gap-2"
            >
              <span>My Waitlist</span>
            </a>

            <a
              href="/bookings/recurring"
              data-testid="link-recurring-booking"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-2"
            >
              <span>+</span>
              <span>Recurring Booking</span>
            </a>

            <a
              href="/bookings/my-bookings"
              data-testid="link-my-bookings-page"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-600/20 transition-all"
            >
              Manage My Bookings
            </a>

            {/* Navigation Tabs */}
            <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                data-testid="tab-schedule"
                onClick={() => setActiveTab('schedule')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                  activeTab === 'schedule'
                    ? 'bg-blue-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Schedule Grid
              </button>
              <button
                type="button"
                data-testid="tab-my-bookings"
                onClick={() => setActiveTab('my-bookings')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                  activeTab === 'my-bookings'
                    ? 'bg-blue-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                My Bookings
              </button>
              {bookedDesks.length > 0 && (
                <button
                  type="button"
                  data-testid="tab-booked-desks"
                  onClick={() => setActiveTab('booked-desks')}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                    activeTab === 'booked-desks'
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Booked Desks
                </button>
              )}
              {userRole === 'workplace_manager' && (
                <button
                  type="button"
                  data-testid="tab-admin"
                  onClick={() => setActiveTab('admin')}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                    activeTab === 'admin'
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Workplace Admin
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Global Success / Error Banners */}
        {successMessage && (
          <div
            role="status"
            data-testid="calendar-success-banner"
            className="p-4 bg-emerald-950/80 border border-emerald-700 text-emerald-200 rounded-xl flex items-center justify-between"
          >
            <span>{successMessage}</span>
            <button
              type="button"
              onClick={() => setSuccessMessage(null)}
              className="text-xs uppercase font-bold text-emerald-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            data-testid="calendar-error-banner"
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

        {/* TAB: Booked Desks with Join Waitlist Buttons */}
        {activeTab === 'booked-desks' && (
          <div className="space-y-4" data-testid="booked-desks-view">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Reserved Desks</h2>
              <span className="text-xs text-slate-400">
                Join the first-in, first-out waitlist to be notified when a desk is cancelled.
              </span>
            </div>

            <div data-testid="booked-desks-list" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {bookedDesks.map((d) => (
                <BookingCard
                  key={d.id}
                  id={d.id}
                  deskId={d.desk_id}
                  spaceLabel={d.space_label}
                  resourceType="desk"
                  floorName={d.floor_name}
                  bookingDate={d.booking_date}
                  startTime={d.start_time}
                  endTime={d.end_time}
                  status={d.status}
                  isBooked={true}
                  canCancel={false}
                  waitlistCount={d.waitlist_count}
                  onJoinWaitlistClick={handleJoinWaitlist}
                />
              ))}
            </div>
          </div>
        )}

        {/* TAB 1: Schedule Grid View */}
        {activeTab === 'schedule' && (
          <div className="space-y-4">
            <DatePickerBar
              selectedDate={selectedDate}
              onDateChange={handleDateChange}
              selectedFloorId={selectedFloorId}
              floors={floors}
              onFloorChange={handleFloorChange}
            />

            <ScheduleGrid
              spaces={spaces}
              selectedDate={selectedDate}
              isLoading={isGridLoading}
            />
          </div>
        )}

        {/* TAB 2: My Bookings with Self-Service Cancellation */}
        {activeTab === 'my-bookings' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Your Scheduled Reservations</h2>
              <span className="text-xs text-slate-400">
                Cancelable prior to scheduled start time
              </span>
            </div>

            {isMyBookingsLoading ? (
              <div data-testid="my-bookings-loading" className="w-full h-40 bg-slate-900 border border-slate-800 rounded-xl p-8 flex items-center justify-center animate-pulse">
                <span className="text-sm text-slate-400">Loading your reservations...</span>
              </div>
            ) : myBookings.length === 0 ? (
              <div data-testid="my-bookings-empty" className="bg-slate-900 border border-dashed border-slate-800 rounded-xl p-12 text-center">
                <h3 className="text-lg font-bold text-white mb-1">No bookings scheduled</h3>
                <p className="text-slate-400 text-sm">
                  You do not have any active or upcoming reservations. Visit the floor plan or schedule grid to reserve a desk.
                </p>
              </div>
            ) : (
              <div
                data-testid="my-bookings-list"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {myBookings.map((b) => (
                  <BookingCard
                    key={b.booking_id}
                    id={b.booking_id}
                    spaceLabel={b.space_label}
                    resourceType={b.resource_type}
                    floorName={b.floor_name}
                    bookingDate={b.booking_date}
                    startTime={b.start_time}
                    endTime={b.end_time}
                    status={b.status}
                    canCancel={b.can_cancel}
                    onCancelClick={promptCancelBooking}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Workplace Manager Administrative Reservations View */}
        {activeTab === 'admin' && userRole === 'workplace_manager' && (
          <div className="space-y-4" data-testid="admin-reservations-view">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white">Workplace Administrative Reservations</h2>
                <p className="text-xs text-slate-400">
                  Manage and override reservations across all floors for operational maintenance.
                </p>
              </div>
            </div>

            {adminBookings.length === 0 ? (
              <div data-testid="admin-bookings-empty" className="bg-slate-900 border border-dashed border-slate-800 rounded-xl p-12 text-center">
                <p className="text-slate-400 text-sm">No reservations found across floors.</p>
              </div>
            ) : (
              <div
                data-testid="admin-bookings-list"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {adminBookings.map((b) => (
                  <BookingCard
                    key={b.booking_id}
                    id={b.booking_id}
                    spaceLabel={b.space_label}
                    resourceType={b.resource_type}
                    floorName={b.floor_name}
                    bookingDate={b.booking_date}
                    startTime={b.start_time}
                    endTime={b.end_time}
                    status={b.status}
                    canCancel={true}
                    isAdmin={true}
                    bookerName={b.booker_name || b.user_id}
                    cancellationReason={b.cancellation_reason}
                    onCancelClick={promptCancelBooking}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Cancellation Confirmation Prompt Modal */}
        {pendingCancelId && (
          <div
            data-testid="cancellation-prompt-modal"
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 shadow-2xl">
              <h3 className="text-lg font-bold text-white mb-2">Cancel Reservation</h3>
              <p className="text-sm text-slate-300 mb-4">
                Are you sure you want to cancel this reservation? This space will become immediately available for other colleagues.
              </p>

              {userRole === 'workplace_manager' && (
                <div className="mb-4">
                  <label htmlFor="cancel-reason-input" className="block text-xs font-semibold text-slate-400 mb-1">
                    Operational Reason (optional)
                  </label>
                  <input
                    id="cancel-reason-input"
                    data-testid="cancel-reason-input"
                    type="text"
                    maxLength={255}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="e.g. Floor maintenance or operational re-layout"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  data-testid="cancel-prompt-dismiss"
                  onClick={() => setPendingCancelId(null)}
                  disabled={isCancelling}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-semibold transition-colors"
                >
                  Keep Reservation
                </button>
                <button
                  type="button"
                  data-testid="confirm-cancel-button"
                  onClick={handleConfirmCancellation}
                  disabled={isCancelling}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-sm font-semibold transition-colors"
                >
                  {isCancelling ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
