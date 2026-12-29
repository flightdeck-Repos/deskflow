import React from 'react';

export interface BookingCardProps {
  id: string;
  spaceLabel: string;
  resourceType: 'desk' | 'room';
  floorName: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: 'confirmed' | 'cancelled' | 'completed' | 'booked';
  canCancel: boolean;
  bookerName?: string;
  cancellationReason?: string | null;
  onCancelClick?: (bookingId: string) => void;
  isAdmin?: boolean;
  // Waitlist capabilities
  isBooked?: boolean;
  deskId?: string;
  waitlistCount?: number;
  onJoinWaitlistClick?: (deskId: string, bookingDate: string) => void;
}

export const BookingCard: React.FC<BookingCardProps> = ({
  id,
  spaceLabel,
  resourceType,
  floorName,
  bookingDate,
  startTime,
  endTime,
  status,
  canCancel,
  bookerName,
  cancellationReason,
  onCancelClick,
  isAdmin = false,
  isBooked = false,
  deskId,
  waitlistCount,
  onJoinWaitlistClick
}) => {
  const isCancelled = status === 'cancelled';
  const isConfirmed = status === 'confirmed';
  const isDeskBooked = isBooked || status === 'booked' || (status === 'confirmed' && !canCancel && !isAdmin);

  return (
    <div
      data-testid={`booking-card-${id}`}
      className={`border rounded-xl p-5 flex flex-col justify-between transition-all ${
        isCancelled
          ? 'bg-slate-900/50 border-slate-800 opacity-70'
          : 'bg-slate-900 border-slate-800 hover:border-slate-700 shadow-md'
      }`}
    >
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-white tracking-wide">{spaceLabel}</h3>
            <span className="text-[10px] px-2 py-0.5 rounded font-semibold uppercase tracking-wider bg-slate-800 text-slate-300">
              {resourceType}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {resourceType === 'desk' && waitlistCount !== undefined && waitlistCount > 0 && (
              <span
                data-testid={`waitlist-count-tag-${id}`}
                className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-950 text-amber-300 border border-amber-800/60"
              >
                {waitlistCount} on waitlist
              </span>
            )}
            <span
              data-testid={`booking-status-${id}`}
              className={`text-xs px-2.5 py-1 rounded-full font-semibold capitalize ${
                isConfirmed
                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60'
                  : isCancelled
                  ? 'bg-red-950 text-red-400 border border-red-800/60'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {status}
            </span>
          </div>
        </div>

        <div className="space-y-1.5 text-xs text-slate-400 mb-4">
          <p className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Floor:</span>
            <span className="text-slate-200">{floorName}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Date:</span>
            <span className="text-slate-200">{bookingDate}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Time:</span>
            <span className="text-slate-200 font-mono">
              {startTime} - {endTime}
            </span>
          </p>
          {bookerName && (
            <p className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">Booker:</span>
              <span className="text-slate-200">{bookerName}</span>
            </p>
          )}
          {cancellationReason && (
            <p className="text-red-400/90 text-xs italic mt-2">
              Cancelled: {cancellationReason}
            </p>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
        {resourceType === 'desk' && isDeskBooked && (
          <div className="w-full flex items-center justify-between gap-2">
            {waitlistCount !== undefined && waitlistCount > 0 ? (
              <span
                data-testid={`waitlist-tag-${id}`}
                className="text-xs text-amber-400 font-medium"
              >
                {waitlistCount} on waitlist
              </span>
            ) : <span />}

            <button
              type="button"
              data-testid={`join-waitlist-btn-${id}`}
              onClick={() => onJoinWaitlistClick && onJoinWaitlistClick(deskId || id, bookingDate)}
              className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors flex items-center gap-1"
            >
              <span>Join Waitlist</span>
            </button>
          </div>
        )}

        {(canCancel || (isAdmin && isConfirmed)) && (
          <div className="ml-auto">
            <button
              type="button"
              data-testid={`cancel-booking-btn-${id}`}
              onClick={() => onCancelClick && onCancelClick(id)}
              className="px-3.5 py-1.5 bg-red-900/60 hover:bg-red-800 text-red-200 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1"
            >
              <span>Cancel Reservation</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
