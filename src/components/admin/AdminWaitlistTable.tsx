'use client';

import React, { useState } from 'react';
import { AdminWaitlistEntryDto } from '../../services/waitlist-service';

export interface AdminWaitlistTableProps {
  entries: AdminWaitlistEntryDto[];
  isLoading?: boolean;
  onRemoveEntry?: (entryId: string, reason: string) => Promise<void>;
  filterDesk: string;
  setFilterDesk: (desk: string) => void;
  filterDate: string;
  setFilterDate: (date: string) => void;
  filterStatus: string;
  setFilterStatus: (status: string) => void;
}

export function AdminWaitlistTable({
  entries,
  isLoading = false,
  onRemoveEntry,
  filterDesk,
  setFilterDesk,
  filterDate,
  setFilterDate,
  filterStatus,
  setFilterStatus
}: AdminWaitlistTableProps) {
  // Cancellation Modal State
  const [selectedEntry, setSelectedEntry] = useState<AdminWaitlistEntryDto | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const openRemoveModal = (entry: AdminWaitlistEntryDto) => {
    setSelectedEntry(entry);
    setCancelReason('');
    setModalError(null);
  };

  const closeRemoveModal = () => {
    setSelectedEntry(null);
    setCancelReason('');
    setModalError(null);
  };

  const handleConfirmRemove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEntry) return;

    if (!cancelReason.trim()) {
      setModalError('Audit cancellation reason is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      setModalError(null);
      if (onRemoveEntry) {
        await onRemoveEntry(selectedEntry.id, cancelReason.trim());
      }
      closeRemoveModal();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Failed to cancel waitlist entry');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="admin-waitlist-table-container">
      {/* Table Filters Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-4">
        {/* Desk Code / UUID Filter */}
        <div className="flex-1">
          <label htmlFor="filter-desk" className="block text-xs font-semibold text-slate-400 mb-1">
            Filter by Desk
          </label>
          <input
            id="filter-desk"
            data-testid="filter-desk-input"
            type="text"
            placeholder="Desk Code or ID (e.g. D-101)"
            value={filterDesk}
            onChange={(e) => setFilterDesk(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Date Filter */}
        <div className="w-full md:w-48">
          <label htmlFor="filter-date" className="block text-xs font-semibold text-slate-400 mb-1">
            Booking Date
          </label>
          <input
            id="filter-date"
            data-testid="filter-date-input"
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Status Filter */}
        <div className="w-full md:w-48">
          <label htmlFor="filter-status" className="block text-xs font-semibold text-slate-400 mb-1">
            Status
          </label>
          <select
            id="filter-status"
            data-testid="filter-status-select"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="waiting">Waiting</option>
            <option value="notified">Notified</option>
            <option value="claimed">Claimed</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {(filterDesk || filterDate || filterStatus !== 'all') && (
          <div className="self-end md:self-center pt-2 md:pt-4">
            <button
              type="button"
              data-testid="btn-reset-filters"
              onClick={() => {
                setFilterDesk('');
                setFilterDate('');
                setFilterStatus('all');
              }}
              className="text-xs text-blue-400 hover:text-blue-300 underline font-semibold"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div
          data-testid="admin-table-loading"
          className="w-full h-48 bg-slate-900 border border-slate-800 rounded-2xl flex items-center justify-center animate-pulse"
        >
          <span className="text-slate-400 text-sm">Loading waitlist entries...</span>
        </div>
      )}

      {/* Table Data View */}
      {!isLoading && entries.length > 0 && (
        <div className="overflow-x-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-xl">
          <table
            className="w-full text-left text-sm text-slate-200"
            data-testid="admin-waitlists-table"
          >
            <thead className="bg-slate-800/80 text-xs uppercase text-slate-400 font-semibold border-b border-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Desk
                </th>
                <th scope="col" className="px-4 py-3">
                  Booking Date
                </th>
                <th scope="col" className="px-4 py-3">
                  Pos.
                </th>
                <th scope="col" className="px-4 py-3">
                  Employee Identity
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Joined At
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {entries.map((entry) => (
                <tr
                  key={entry.id}
                  data-testid={`waitlist-row-${entry.id}`}
                  className="hover:bg-slate-800/40 transition-colors"
                >
                  {/* Desk Info */}
                  <td className="px-4 py-3 font-semibold text-white whitespace-nowrap">
                    <span data-testid={`row-desk-name-${entry.id}`}>{entry.desk_name}</span>
                    <span className="block text-[11px] text-slate-500 font-mono">
                      {entry.desk_id}
                    </span>
                  </td>

                  {/* Booking Date */}
                  <td className="px-4 py-3 whitespace-nowrap" data-testid={`row-date-${entry.id}`}>
                    {entry.booking_date}
                  </td>

                  {/* Queue Position */}
                  <td className="px-4 py-3 font-bold text-blue-400" data-testid={`row-pos-${entry.id}`}>
                    #{entry.queue_position}
                  </td>

                  {/* Employee Identities */}
                  <td className="px-4 py-3" data-testid={`row-employee-${entry.id}`}>
                    <div className="font-semibold text-white">{entry.user_name}</div>
                    <div className="text-xs text-slate-400">{entry.user_email}</div>
                    <div className="text-[10px] text-slate-500 font-mono">ID: {entry.user_id}</div>
                  </td>

                  {/* Status Badge */}
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      data-testid={`row-status-${entry.id}`}
                      className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full inline-block ${
                        entry.status === 'notified'
                          ? 'bg-amber-950 text-amber-400 border border-amber-800'
                          : entry.status === 'claimed'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : entry.status === 'waiting'
                              ? 'bg-blue-950 text-blue-400 border border-blue-800'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {entry.status}
                    </span>
                  </td>

                  {/* Joined Timestamp */}
                  <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">
                    {new Date(entry.created_at).toLocaleString()}
                  </td>

                  {/* Admin Actions */}
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {entry.status !== 'cancelled' && entry.status !== 'claimed' ? (
                      <button
                        type="button"
                        data-testid={`btn-remove-entry-${entry.id}`}
                        onClick={() => openRemoveModal(entry)}
                        className="px-3 py-1 bg-red-950/80 hover:bg-red-900 border border-red-800 text-red-300 rounded-lg text-xs font-semibold transition-colors shadow-sm"
                      >
                        Remove
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500 italic">No actions</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && entries.length === 0 && (
        <div
          data-testid="admin-table-empty"
          className="bg-slate-900 border border-dashed border-slate-800 rounded-2xl p-12 text-center"
        >
          <div className="w-12 h-12 bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-3 text-slate-400 text-xl font-bold">
            📋
          </div>
          <h3 className="text-base font-bold text-white mb-1">No waitlists found for selected filters</h3>
          <p className="text-xs text-slate-400">
            There are currently no waitlist entries matching the selected desk, date, or status criteria.
          </p>
        </div>
      )}

      {/* Admin Cancellation Action Modal */}
      {selectedEntry && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="admin-cancel-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">Cancel Waitlist Entry</h3>
              <button
                type="button"
                onClick={closeRemoveModal}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <p className="text-sm text-slate-300">
              Are you sure you want to remove <span className="font-semibold text-white">{selectedEntry.user_name}</span> ({selectedEntry.user_email}) from the waitlist for desk <span className="font-semibold text-white">{selectedEntry.desk_name}</span> on <span className="font-semibold text-white">{selectedEntry.booking_date}</span>?
            </p>

            {modalError && (
              <div
                role="alert"
                data-testid="admin-modal-error"
                className="p-3 bg-red-950/80 border border-red-700 text-red-200 text-xs rounded-xl"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleConfirmRemove} className="space-y-4">
              <div>
                <label
                  htmlFor="cancel-reason-input"
                  className="block text-xs font-semibold text-slate-400 mb-1"
                >
                  Audit Reason <span className="text-red-400">*</span>
                </label>
                <textarea
                  id="cancel-reason-input"
                  data-testid="admin-cancel-reason-input"
                  required
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Provide an administrative reason for audit logging..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  data-testid="btn-modal-cancel"
                  onClick={closeRemoveModal}
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="btn-modal-confirm-remove"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-xl text-xs font-bold transition-colors shadow-lg shadow-red-600/30"
                >
                  {isSubmitting ? 'Removing...' : 'Confirm Removal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminWaitlistTable;
