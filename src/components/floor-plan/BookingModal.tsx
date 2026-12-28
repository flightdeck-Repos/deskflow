import React, { useState } from 'react';

export interface BookingModalProps {
  isOpen: boolean;
  resourceId: string;
  resourceType: 'desk' | 'room';
  spaceLabel: string;
  floorId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  onClose: () => void;
  onConfirm: (bookingDetails: {
    resourceId: string;
    resourceType: 'desk' | 'room';
    floorId: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
  }) => Promise<void>;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  resourceId,
  resourceType,
  spaceLabel,
  floorId,
  bookingDate,
  startTime: initialStartTime,
  endTime: initialEndTime,
  onClose,
  onConfirm
}) => {
  const [date, setDate] = useState<string>(bookingDate || '2026-04-15');
  const [start, setStart] = useState<string>(initialStartTime || '09:00');
  const [end, setEnd] = useState<string>(initialEndTime || '17:00');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  // Validation rules based on spec:
  // Operating hours: 08:00 to 20:00
  // Duration: 30 minutes to 8 hours
  const parseTimeToMinutes = (t: string) => {
    const [hh, mm] = t.split(':').map(Number);
    return hh * 60 + mm;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const startMin = parseTimeToMinutes(start);
    const endMin = parseTimeToMinutes(end);
    const operatingStart = 8 * 60; // 08:00
    const operatingEnd = 20 * 60;  // 20:00

    if (startMin < operatingStart || endMin > operatingEnd) {
      setErrorMessage('Reservations must be within operating hours (08:00 to 20:00).');
      return;
    }

    const duration = endMin - startMin;
    if (duration < 30) {
      setErrorMessage('Minimum reservation duration is 30 minutes.');
      return;
    }

    if (duration > 8 * 60) {
      setErrorMessage('Maximum reservation duration is 8 hours.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onConfirm({
        resourceId,
        resourceType,
        floorId,
        bookingDate: date,
        startTime: start,
        endTime: end
      });
      setIsSubmitting(false);
      onClose();
    } catch (err: unknown) {
      setIsSubmitting(false);
      const msg = err instanceof Error ? err.message : 'Reservation failed. Please try again.';
      setErrorMessage(msg);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      data-testid="booking-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    >
      <div className="bg-slate-800 border border-slate-700 text-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in duration-150">
        <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-4">
          <h2 id="modal-title" className="text-xl font-bold text-slate-100">
            Confirm Space Reservation
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-white transition-colors text-lg"
          >
            ✕
          </button>
        </div>

        <div className="mb-4 p-3 bg-slate-700/50 rounded-lg">
          <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold block">
            Selected Space
          </span>
          <span
            data-testid="modal-space-label"
            className="text-lg font-bold text-emerald-400"
          >
            {spaceLabel}
          </span>
          <span className="text-xs text-slate-400 block capitalize">
            Type: {resourceType}
          </span>
        </div>

        {errorMessage && (
          <div
            role="alert"
            data-testid="modal-error-banner"
            className="mb-4 p-3 bg-red-900/60 border border-red-500 rounded text-red-200 text-sm"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="booking-date" className="block text-sm font-medium text-slate-300 mb-1">
              Booking Date
            </label>
            <input
              id="booking-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="start-time" className="block text-sm font-medium text-slate-300 mb-1">
                Start Time
              </label>
              <input
                id="start-time"
                type="time"
                value={start}
                min="08:00"
                max="20:00"
                step="900"
                onChange={(e) => setStart(e.target.value)}
                required
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="end-time" className="block text-sm font-medium text-slate-300 mb-1">
                End Time
              </label>
              <input
                id="end-time"
                type="time"
                value={end}
                min="08:00"
                max="20:00"
                step="900"
                onChange={(e) => setEnd(e.target.value)}
                required
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Operating hours: 08:00 to 20:00. Allowed duration: 30 minutes to 8 hours.
          </p>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-700">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg font-medium text-sm transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              data-testid="confirm-booking-submit-btn"
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-600 text-white rounded-lg font-semibold text-sm transition-colors flex items-center gap-2"
            >
              {isSubmitting ? 'Confirming...' : 'Confirm Reservation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
