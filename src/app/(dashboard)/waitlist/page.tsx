'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { WaitlistEntryDto } from '../../../services/waitlist-service';
import { ActiveWaitlistCard } from '../../../components/waitlist/ActiveWaitlistCard';

export interface WaitlistPageProps {
  initialEntries?: WaitlistEntryDto[];
  authToken?: string | null;
  onApiClaimDesk?: (entryId: string) => Promise<any>;
  onApiLeaveWaitlist?: (entryId: string) => Promise<any>;
}

export default function WaitlistDashboardPage({
  initialEntries,
  authToken,
  onApiClaimDesk,
  onApiLeaveWaitlist
}: WaitlistPageProps) {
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

  const [entries, setEntries] = useState<WaitlistEntryDto[]>(initialEntries || []);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Leave modal state
  const [pendingLeaveId, setPendingLeaveId] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState<boolean>(false);

  // Claim desk in-progress state
  const [claimingId, setClaimingId] = useState<string | null>(null);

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

  const loadMyWaitlists = useCallback(async () => {
    if (initialEntries) return;

    try {
      setIsLoading(true);
      const token = getEffectiveToken();
      if (!token) return;

      const res = await fetch('/api/v1/waitlists/me', {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.status === 401) {
        setIsAuthenticated(false);
        if (typeof window !== 'undefined') window.location.href = '/login?error=401';
        return;
      }

      if (!res.ok) {
        throw new Error('Failed to load waitlist entries');
      }

      const data = await res.json();
      setEntries(data.items || []);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Error loading waitlists');
    } finally {
      setIsLoading(false);
    }
  }, [initialEntries, getEffectiveToken]);

  useEffect(() => {
    if (isAuthenticated) {
      loadMyWaitlists();
    }
  }, [isAuthenticated, loadMyWaitlists]);

  // Prompt Leave Modal
  const promptLeaveWaitlist = (entryId: string) => {
    setPendingLeaveId(entryId);
  };

  // Confirm Leave Waitlist
  const handleConfirmLeave = async () => {
    if (!pendingLeaveId) return;

    try {
      setIsLeaving(true);
      setErrorMessage(null);

      if (onApiLeaveWaitlist) {
        await onApiLeaveWaitlist(pendingLeaveId);
      } else {
        const token = getEffectiveToken();
        const res = await fetch(`/api/v1/waitlists/${pendingLeaveId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });

        if (res.status === 401) {
          setIsAuthenticated(false);
          if (typeof window !== 'undefined') window.location.href = '/login?error=401';
          return;
        }

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Failed to leave waitlist');
        }
      }

      setEntries((prev) => prev.filter((e) => e.id !== pendingLeaveId));
      setSuccessMessage('You have left the waitlist for this desk.');
      setPendingLeaveId(null);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to leave waitlist');
    } finally {
      setIsLeaving(false);
    }
  };

  // Handle Claim Desk Action
  const handleClaimDesk = async (entryId: string) => {
    try {
      setClaimingId(entryId);
      setErrorMessage(null);

      if (onApiClaimDesk) {
        await onApiClaimDesk(entryId);
      } else {
        const token = getEffectiveToken();
        const res = await fetch(`/api/v1/waitlists/${entryId}/claim`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          }
        });

        if (res.status === 401) {
          setIsAuthenticated(false);
          if (typeof window !== 'undefined') window.location.href = '/login?error=401';
          return;
        }

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Failed to claim desk');
        }
      }

      setSuccessMessage('Desk claimed successfully! A confirmed booking has been created.');
      setEntries((prev) => prev.filter((e) => e.id !== entryId));
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to claim desk');
    } finally {
      setClaimingId(null);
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
            An active authenticated session is required to view your personal waitlist queues. Redirecting to sign in...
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

  const activeEntries = entries.filter((e) => e.status === 'waiting' || e.status === 'notified');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
              My Desk Waitlist Queues
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Track your anonymized queue positions, monitor claim countdown timers, and claim freed desks.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto">
            <a
              href="/bookings"
              data-testid="link-back-to-bookings"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-semibold transition-colors"
            >
              Back to Bookings
            </a>
          </div>
        </header>

        {/* Global Notifications */}
        {successMessage && (
          <div
            role="status"
            data-testid="waitlist-success-banner"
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
            data-testid="waitlist-error-banner"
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

        {/* Active Queues Content */}
        {isLoading ? (
          <div
            data-testid="waitlist-loading"
            className="w-full h-40 bg-slate-900 border border-slate-800 rounded-xl p-8 flex items-center justify-center animate-pulse"
          >
            <span className="text-sm text-slate-400">Loading your active waitlists...</span>
          </div>
        ) : activeEntries.length === 0 ? (
          <div
            data-testid="waitlist-empty-state"
            className="bg-slate-900 border border-dashed border-slate-800 rounded-xl p-12 text-center"
          >
            <h3 className="text-lg font-bold text-white mb-1">You have no active desk waitlists</h3>
            <p className="text-slate-400 text-sm mb-6">
              When desks are fully reserved on /bookings, you can join a waitlist to claim them if cancelled.
            </p>
            <a
              href="/bookings"
              className="inline-block px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-semibold transition-colors"
            >
              Browse Desks on /bookings
            </a>
          </div>
        ) : (
          <div
            data-testid="active-waitlist-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {activeEntries.map((entry) => (
              <ActiveWaitlistCard
                key={entry.id}
                entry={entry}
                onClaimDesk={handleClaimDesk}
                onLeaveClick={promptLeaveWaitlist}
                isClaiming={claimingId === entry.id}
              />
            ))}
          </div>
        )}

        {/* Leave Confirmation Modal */}
        {pendingLeaveId && (
          <div
            data-testid="leave-waitlist-modal"
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 shadow-2xl">
              <h3 className="text-lg font-bold text-white mb-2">Leave Desk Waitlist</h3>
              <p className="text-sm text-slate-300 mb-6">
                Are you sure you want to leave the waitlist for this desk? If you change your mind later, you will lose your current queue position and be placed at the end of the queue.
              </p>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  data-testid="leave-modal-cancel"
                  onClick={() => setPendingLeaveId(null)}
                  disabled={isLeaving}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-semibold transition-colors"
                >
                  Stay in Queue
                </button>
                <button
                  type="button"
                  data-testid="leave-modal-confirm"
                  onClick={handleConfirmLeave}
                  disabled={isLeaving}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-sm font-semibold transition-colors"
                >
                  {isLeaving ? 'Leaving...' : 'Confirm Leave'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
