import React from 'react';

export interface BottomSheetProps {
  isOpen: boolean;
  spaceLabel: string;
  spaceType: 'desk' | 'room';
  status: 'available' | 'booked';
  bookerDisplayName?: string | null;
  capacity?: number;
  onReserve: () => void;
  onClose: () => void;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  spaceLabel,
  spaceType,
  status,
  bookerDisplayName,
  capacity,
  onReserve,
  onClose
}) => {
  if (!isOpen) return null;

  return (
    <div
      data-testid="bottom-sheet"
      className="fixed inset-x-0 bottom-0 z-40 bg-slate-800 border-t border-slate-700 p-5 rounded-t-2xl shadow-2xl transition-transform ease-out duration-300 md:hidden"
    >
      <div className="w-12 h-1.5 bg-slate-600 rounded-full mx-auto mb-4" />
      <div className="flex items-start justify-between">
        <div>
          <span className="text-xs uppercase font-bold tracking-wider text-slate-400">
            {spaceType}
          </span>
          <h3 data-testid="bottom-sheet-space-label" className="text-xl font-bold text-white">
            {spaceLabel}
          </h3>
          {capacity !== undefined && (
            <p className="text-xs text-slate-300 mt-1">Capacity: {capacity} people</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close bottom sheet"
          className="text-slate-400 hover:text-white p-1 text-sm"
        >
          ✕
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <span
          className={`inline-block w-3 h-3 rounded-full ${
            status === 'available' ? 'bg-emerald-500' : 'bg-red-500'
          }`}
        />
        <span
          data-testid="bottom-sheet-status"
          className={`text-sm font-semibold capitalize ${
            status === 'available' ? 'text-emerald-400' : 'text-red-400'
          }`}
        >
          {status}
        </span>
        {status === 'booked' && bookerDisplayName && (
          <span className="text-xs text-slate-400 ml-2">
            Reserved by {bookerDisplayName}
          </span>
        )}
      </div>

      <div className="mt-5">
        {status === 'available' ? (
          <button
            type="button"
            data-testid="bottom-sheet-reserve-btn"
            onClick={onReserve}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-semibold rounded-xl text-center shadow"
          >
            Reserve {spaceLabel}
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="w-full py-3 bg-slate-700 text-slate-400 font-medium rounded-xl text-center cursor-not-allowed"
          >
            Space Occupied
          </button>
        )}
      </div>
    </div>
  );
};
