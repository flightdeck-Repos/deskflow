import React from 'react';

export interface OccurrenceItem {
  date: string;
  start_time: string;
  end_time: string;
  has_conflict: boolean;
  conflicting_booking_id?: string | null;
}

export interface ConflictReviewDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  occurrences: OccurrenceItem[];
  conflictsCount: number;
  skipConflicted: boolean;
  onToggleSkipConflicted: (skip: boolean) => void;
  onConfirmSeries: () => Promise<void>;
  onSelectAlternativeResource?: () => void;
  isSubmitting?: boolean;
  resourceLabel?: string;
}

export const ConflictReviewDrawer: React.FC<ConflictReviewDrawerProps> = ({
  isOpen,
  onClose,
  occurrences,
  conflictsCount,
  skipConflicted,
  onToggleSkipConflicted,
  onConfirmSeries,
  onSelectAlternativeResource,
  isSubmitting = false,
  resourceLabel = 'Selected Resource'
}) => {
  if (!isOpen) return null;

  const validOccurrencesCount = occurrences.filter((o) => !o.has_conflict).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Conflict Review Drawer"
      data-testid="conflict-review-drawer"
      className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm flex justify-end"
    >
      <div className="w-full max-w-xl bg-slate-900 border-l border-slate-800 text-slate-100 h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="p-6 border-b border-slate-800 flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
              <h2 className="text-xl font-extrabold text-white">Conflict Review</h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Evaluating recurring schedule for <span className="text-blue-400 font-semibold">{resourceLabel}</span>
            </p>
          </div>
          <button
            type="button"
            data-testid="close-drawer-btn"
            onClick={onClose}
            aria-label="Close drawer"
            className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Drawer Summary Banner */}
        <div className="p-6 bg-slate-950/60 border-b border-slate-800">
          {conflictsCount > 0 ? (
            <div
              data-testid="conflict-warning-summary"
              className="p-4 rounded-xl bg-amber-950/60 border border-amber-600/50 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-amber-300">
                  ⚠️ {conflictsCount} Overlapping Slot{conflictsCount > 1 ? 's' : ''} Flagged
                </span>
                <span className="text-xs bg-amber-500/20 text-amber-300 px-2.5 py-0.5 rounded-full font-semibold">
                  Action Required
                </span>
              </div>
              <p className="text-xs text-amber-200/80 leading-relaxed">
                Some requested dates are already booked by colleagues. You can skip the conflicted dates or choose an alternative desk/room.
              </p>

              <div className="mt-2 pt-2 border-t border-amber-800/40 flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="skip-conflicts-toggle"
                    checked={skipConflicted}
                    onChange={(e) => onToggleSkipConflicted(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-700 bg-slate-800 text-blue-600 focus:ring-blue-500"
                  />
                  Skip conflicted dates and book available {validOccurrencesCount} slots
                </label>
              </div>
            </div>
          ) : (
            <div
              data-testid="all-clear-summary"
              className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-600/40 flex items-center gap-3"
            >
              <span className="text-emerald-400 text-lg">✓</span>
              <div>
                <p className="text-sm font-bold text-emerald-300">All dates available</p>
                <p className="text-xs text-emerald-200/70">
                  All {occurrences.length} occurrences can be booked without any conflicts.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Occurrence List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3" data-testid="occurrences-list">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Occurrence Breakdown ({occurrences.length} total)
          </h3>

          {occurrences.map((occ, idx) => (
            <div
              key={`${occ.date}-${idx}`}
              data-testid={`occurrence-row-${occ.date}`}
              className={`p-3.5 rounded-xl border flex items-center justify-between transition-colors ${
                occ.has_conflict
                  ? 'bg-red-950/30 border-red-800/60 text-red-200'
                  : 'bg-slate-800/60 border-slate-700/60 text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-2.5 h-2.5 rounded-full ${
                    occ.has_conflict ? 'bg-red-500' : 'bg-emerald-500'
                  }`}
                />
                <div>
                  <div className="font-semibold text-sm text-white">{occ.date}</div>
                  <div className="text-xs text-slate-400">
                    {occ.start_time} - {occ.end_time}
                  </div>
                </div>
              </div>

              <div>
                {occ.has_conflict ? (
                  <span
                    data-testid={`conflict-badge-${occ.date}`}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-red-900/60 border border-red-700 text-red-300 font-medium"
                  >
                    Conflict Detected
                  </span>
                ) : (
                  <span
                    data-testid={`available-badge-${occ.date}`}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-emerald-900/40 border border-emerald-700 text-emerald-300 font-medium"
                  >
                    Available
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Drawer Actions */}
        <div className="p-6 border-t border-slate-800 bg-slate-950 space-y-3">
          {conflictsCount > 0 && onSelectAlternativeResource && (
            <button
              type="button"
              data-testid="select-alternative-btn"
              onClick={onSelectAlternativeResource}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold transition-colors border border-slate-700"
            >
              Select Alternative Desk or Room
            </button>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="cancel-drawer-btn"
              onClick={onClose}
              disabled={isSubmitting}
              className="w-1/3 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold transition-colors"
            >
              Back
            </button>
            <button
              type="button"
              data-testid="confirm-recurring-btn"
              onClick={onConfirmSeries}
              disabled={isSubmitting || (conflictsCount > 0 && !skipConflicted)}
              className="w-2/3 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-bold shadow-lg shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
            >
              {isSubmitting
                ? 'Confirming...'
                : conflictsCount > 0 && skipConflicted
                ? `Confirm (${validOccurrencesCount} Dates)`
                : `Confirm Recurring Series`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
