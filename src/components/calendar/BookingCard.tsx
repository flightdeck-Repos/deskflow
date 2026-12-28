import React from 'react';

export interface BookingCardProps {
  id: string;
  spaceLabel: string;
  resourceType: 'desk' | 'room';
  floorName: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  canCancel: boolean;
  bookerName?: string;
  cancellationReason?: string | null;
  onCancelClick?: (bookingId: string) => void;
  isAdmin?: boolean;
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
  isAdmin = false
}) => {
  const isCancelled = status === 'cancelled';
  const isConfirmed = status === 'confirmed';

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

      {(canCancel || (isAdmin && isConfirmed)) && (
        <div className="pt-3 border-t border-slate-800 flex justify-end">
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
  );
};
