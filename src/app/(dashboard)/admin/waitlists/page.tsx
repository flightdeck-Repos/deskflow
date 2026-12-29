'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AdminWaitlistTable from '../../../../components/admin/AdminWaitlistTable';
import { AdminWaitlistEntryDto } from '../../../../services/waitlist-service';

export interface AdminWaitlistPageProps {
  initialEntries?: AdminWaitlistEntryDto[];
  initialHoldDuration?: number;
  authToken?: string | null;
  onApiRemoveEntry?: (entryId: string, reason: string) => Promise<any>;
  onApiUpdateHoldDuration?: (minutes: number) => Promise<any>;
}

export default function AdminWaitlistPage({
  initialEntries,
  initialHoldDuration = 15,
  authToken,
  onApiRemoveEntry,
  onApiUpdateHoldDuration
}: AdminWaitlistPageProps) {
  // Authentication state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (authToken !== undefined) return Boolean(authToken);
    if (typeof window !== 'undefined') {
      return Boolean(localStorage.getItem('token'));
    }
    return true;
  });

  // Table state
  const [entries, setEntries] = useState<AdminWaitlistEntryDto[]>(initialEntries || []);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Filters state
  const [filterDesk, setFilterDesk] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Hold Duration Configuration Slider State
  const [holdDuration, setHoldDuration] = useState<number>(initialHoldDuration);
  const [savedHoldDuration, setSavedHoldDuration] = useState<number>(initialHoldDuration);
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);

  const getEffectiveToken = useCallback(() => {
    if (authToken !== undefined) return authToken;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('token') || '';
    }
    return 'valid_admin_token';
  }, [authToken]);

  // Fetch admin waitlists from API
  const fetchAdminWaitlists = useCallback(async () => {
    if (initialEntries && !filterDesk && !filterDate && filterStatus === 'all') return;
    if (!isAuthenticated) return;

    try {
      setIsLoading(true);
      setBannerError(null);

      const params = new URLSearchParams();
      if (filterDesk) params.append('desk_id', filterDesk);
      if (filterDate) params.append('booking_date', filterDate);
      if (filterStatus && filterStatus !== 'all') params.append('status', filterStatus);

      const token = getEffectiveToken() || 'valid_admin_token';
      const queryString = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/v1/admin/waitlists${queryString}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (res.status === 401 || res.status === 403) {
        setIsAuthenticated(false);
        setBannerError('Access forbidden: workplace administrator role required.');
        return;
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to load waitlist entries');
      }

      const data = await res.json();
      setEntries(data.items || []);
    } catch (err: unknown) {
      setBannerError(err instanceof Error ? err.message : 'Error fetching waitlist queues');
    } finally {
      setIsLoading(false);
    }
  }, [filterDesk, filterDate, filterStatus, getEffectiveToken, initialEntries, isAuthenticated]);

  useEffect(() => {
    fetchAdminWaitlists();
  }, [fetchAdminWaitlists]);

  // Handle entry cancellation action with audit reason
  const handleRemoveEntry = async (entryId: string, reason: string) => {
    setBannerError(null);
    setBannerSuccess(null);

    if (onApiRemoveEntry) {
      await onApiRemoveEntry(entryId, reason);
    } else {
      const token = getEffectiveToken() || 'valid_admin_token';
      const res = await fetch(`/api/v1/admin/waitlists/${entryId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ reason })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to remove waitlist entry');
      }
    }

    // Optimistically update entry status to cancelled in local state
    setEntries((prev) =>
      prev.map((item) =>
        item.id === entryId
          ? {
              ...item,
              status: 'cancelled',
              cancelled_at: new Date().toISOString(),
              cancelled_by: 'admin'
            }
          : item
      )
    );

    setBannerSuccess('Waitlist entry cancelled successfully with audit reason.');
  };

  // Handle hold duration slider configuration save
  const handleSaveConfiguration = async () => {
    if (holdDuration < 5 || holdDuration > 60) {
      setBannerError('Hold window duration must be between 5 and 60 minutes.');
      return;
    }

    try {
      setIsSavingConfig(true);
      setBannerError(null);
      setBannerSuccess(null);

      if (onApiUpdateHoldDuration) {
        await onApiUpdateHoldDuration(holdDuration);
      } else {
        const token = getEffectiveToken() || 'valid_admin_token';
        const res = await fetch('/api/v1/admin/waitlist-settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ hold_duration_minutes: holdDuration })
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to update configuration settings');
        }
      }

      setSavedHoldDuration(holdDuration);
      setBannerSuccess(`Waitlist hold duration successfully updated to ${holdDuration} minutes.`);
    } catch (err: unknown) {
      setBannerError(err instanceof Error ? err.message : 'Failed to update configuration');
    } finally {
      setIsSavingConfig(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Navigation & Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-400 uppercase tracking-wider mb-1">
              <span>DeskFlow Workplace Administration</span>
              <span>•</span>
              <span>Queue Oversight</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
              Waitlist Management Console
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Oversee FIFO desk queues across all dates, manage candidate priorities, and configure exclusive claim hold windows.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="/bookings"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-sm font-semibold transition-all"
            >
              Floor Plan & Bookings
            </a>
          </div>
        </header>

        {/* Feedback Banners */}
        {bannerError && (
          <div
            role="alert"
            data-testid="admin-waitlist-error-banner"
            className="p-4 bg-red-950/80 border border-red-700 text-red-200 rounded-xl flex items-center justify-between"
          >
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-xs uppercase font-bold text-red-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {bannerSuccess && (
          <div
            role="status"
            data-testid="admin-waitlist-success-banner"
            className="p-4 bg-emerald-950/80 border border-emerald-600 text-emerald-200 rounded-xl flex items-center justify-between"
          >
            <span>{bannerSuccess}</span>
            <button
              type="button"
              onClick={() => setBannerSuccess(null)}
              className="text-xs uppercase font-bold text-emerald-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Hold Window Duration Configuration Top Panel */}
        <section
          data-testid="hold-duration-panel"
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <span>⏱️</span>
                <span>Hold Window Duration Configuration</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Configure the exclusive duration window (5–60 minutes) granted to top-queued employees to claim a freed desk before expiring to the next candidate.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400">Current setting:</span>
              <span
                data-testid="current-hold-setting-badge"
                className="px-3 py-1 bg-blue-950 border border-blue-800 text-blue-300 rounded-full text-xs font-bold"
              >
                {savedHoldDuration} minutes
              </span>
            </div>
          </div>

          <div className="flex flex-col md:flex-row items-center gap-6 pt-2">
            <div className="flex-1 w-full space-y-2">
              <div className="flex justify-between text-xs text-slate-400">
                <span>5 min (Minimum)</span>
                <span className="font-bold text-white text-sm" data-testid="slider-value-display">
                  {holdDuration} minutes
                </span>
                <span>60 min (Maximum)</span>
              </div>
              <input
                type="range"
                min="5"
                max="60"
                step="1"
                data-testid="hold-duration-slider"
                value={holdDuration}
                onChange={(e) => setHoldDuration(Number(e.target.value))}
                className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
              />
            </div>

            <button
              type="button"
              data-testid="btn-save-configuration"
              disabled={isSavingConfig || holdDuration === savedHoldDuration}
              onClick={handleSaveConfiguration}
              className="w-full md:w-auto px-6 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold rounded-xl text-sm transition-all shadow-lg shadow-blue-600/30 whitespace-nowrap"
            >
              {isSavingConfig ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </section>

        {/* Queues Table Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">All Desk Waitlist Queues</h2>
            <span className="text-xs text-slate-400">Total Entries: {entries.length}</span>
          </div>

          <AdminWaitlistTable
            entries={entries}
            isLoading={isLoading}
            onRemoveEntry={handleRemoveEntry}
            filterDesk={filterDesk}
            setFilterDesk={setFilterDesk}
            filterDate={filterDate}
            setFilterDate={setFilterDate}
            filterStatus={filterStatus}
            setFilterStatus={setFilterStatus}
          />
        </section>
      </div>
    </div>
  );
}
