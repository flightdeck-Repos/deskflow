'use client';

import React, { useState, useEffect } from 'react';
import { WaitlistEntryDto } from '../../services/waitlist-service';

export interface ActiveWaitlistCardProps {
  entry: WaitlistEntryDto;
  onClaimDesk?: (entryId: string) => void;
  onLeaveClick?: (entryId: string) => void;
  isClaiming?: boolean;
}

export const ActiveWaitlistCard: React.FC<ActiveWaitlistCardProps> = ({
  entry,
  onClaimDesk,
  onLeaveClick,
  isClaiming = false
}) => {
  const isNotified = entry.status === 'notified';
  const isWaiting = entry.status === 'waiting';

  // Calculate remaining seconds if hold_expires_at is present
  const calculateRemainingSeconds = (): number => {
    if (!entry.hold_expires_at) return 0;
    const expiry = new Date(entry.hold_expires_at).getTime();
    const now = Date.now();
    return Math.max(0, Math.floor((expiry - now) / 1000));
  };

  const [remainingSeconds, setRemainingSeconds] = useState<number>(calculateRemainingSeconds);

  useEffect(() => {
    if (!isNotified || !entry.hold_expires_at) return;

    setRemainingSeconds(calculateRemainingSeconds());
    const interval = setInterval(() => {
      const rem = calculateRemainingSeconds();
      setRemainingSeconds(rem);
      if (rem <= 0) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [entry.hold_expires_at, isNotified]);

  const formatTime = (totalSeconds: number): string => {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  };

  return (
    <div
      data-testid={`active-waitlist-card-${entry.id}`}
      className={`border rounded-xl p-5 flex flex-col justify-between transition-all bg-slate-900 border-slate-800 shadow-md ${
        isNotified ? 'ring-2 ring-emerald-500/50 border-emerald-600/50' : 'hover:border-slate-700'
      }`}
    >
      <div>
        {/* Header row: Desk Name & Status Badge */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <h3
              data-testid={`waitlist-desk-name-${entry.id}`}
              className="text-lg font-bold text-white tracking-wide"
            >
              {entry.desk_name || 'Desk'}
            </h3>
            <span className="text-[10px] px-2 py-0.5 rounded font-semibold uppercase tracking-wider bg-slate-800 text-slate-300">
              Desk Waitlist
            </span>
          </div>

          <span
            data-testid={`waitlist-status-${entry.id}`}
            className={`text-xs px-2.5 py-1 rounded-full font-semibold capitalize ${
              isNotified
                ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60 animate-pulse'
                : isWaiting
                ? 'bg-amber-950 text-amber-400 border border-amber-800/60'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {entry.status}
          </span>
        </div>

        {/* Details: Date, Queue Position, Timestamp */}
        <div className="space-y-1.5 text-xs text-slate-400 mb-4">
          <p className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Date:</span>
            <span data-testid={`waitlist-date-${entry.id}`} className="text-slate-200">
              {entry.booking_date}
            </span>
          </p>

          <p className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Queue Position:</span>
            <span
              data-testid={`waitlist-position-${entry.id}`}
              className="text-slate-100 font-bold bg-slate-800 px-2 py-0.5 rounded"
            >
              #{entry.queue_position} in line
            </span>
          </p>

          {isNotified && (
            <div
              data-testid={`countdown-timer-container-${entry.id}`}
              className="mt-3 p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-lg text-emerald-200"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Hold Window Remaining:</span>
                <span
                  data-testid={`countdown-timer-${entry.id}`}
                  className="font-mono text-base font-extrabold text-emerald-300"
                >
                  {remainingSeconds > 0 ? formatTime(remainingSeconds) : 'Expired'}
                </span>
              </div>
              <p className="text-[11px] text-emerald-400/80 mt-1">
                Claim this desk before the hold window expires to secure your confirmed reservation.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
        <button
          type="button"
          data-testid={`leave-waitlist-btn-${entry.id}`}
          onClick={() => onLeaveClick && onLeaveClick(entry.id)}
          className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold transition-colors"
        >
          Leave Waitlist
        </button>

        {isNotified && (
          <button
            type="button"
            data-testid={`claim-desk-btn-${entry.id}`}
            onClick={() => onClaimDesk && onClaimDesk(entry.id)}
            disabled={isClaiming || remainingSeconds <= 0}
            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 text-white rounded-lg text-xs font-bold shadow-md transition-colors flex items-center gap-1"
          >
            <span>{isClaiming ? 'Claiming...' : 'Claim Desk'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
