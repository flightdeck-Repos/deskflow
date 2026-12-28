import React from 'react';

export const OPERATING_HOURS = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00'
];

export interface SpaceRow {
  id: string;
  code: string; // desk code or room name
  type: 'desk' | 'room';
  // Availability status per hourly interval (e.g., '08:00' represents 08:00-09:00 interval)
  slots: Record<string, 'available' | 'booked'>;
  bookerNames?: Record<string, string>;
}

export interface ScheduleGridProps {
  spaces: SpaceRow[];
  selectedDate: string;
  onSlotClick?: (resourceId: string, timeSlot: string, resourceType: 'desk' | 'room') => void;
  isLoading?: boolean;
}

export const ScheduleGrid: React.FC<ScheduleGridProps> = ({
  spaces,
  selectedDate,
  onSlotClick,
  isLoading = false
}) => {
  // Slots to render: from 08:00 up to 19:00 (which spans to 20:00), showing all 13 boundary markers
  const hourSlots = OPERATING_HOURS.slice(0, -1); // 08:00 through 19:00 intervals

  if (isLoading) {
    return (
      <div data-testid="schedule-grid-loading" className="w-full h-80 bg-slate-900 border border-slate-800 rounded-xl p-8 flex flex-col items-center justify-center animate-pulse">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
        <span className="text-sm text-slate-400">Loading schedule matrix...</span>
      </div>
    );
  }

  if (spaces.length === 0) {
    return (
      <div data-testid="schedule-grid-empty" className="w-full h-72 bg-slate-900 border border-dashed border-slate-800 rounded-xl p-8 flex flex-col items-center justify-center text-center">
        <p className="text-lg font-semibold text-slate-300">No spaces available</p>
        <p className="text-sm text-slate-500 mt-1">No desks or meeting rooms found for the selected floor and date.</p>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto bg-slate-900 border border-slate-800 rounded-xl shadow-lg" data-testid="schedule-grid">
      <div className="min-w-[800px]">
        {/* Table Header with Operating Hours from 08:00 to 20:00 */}
        <div className="grid grid-cols-13 bg-slate-950 border-b border-slate-800 text-xs font-semibold text-slate-400 sticky top-0 z-10" style={{ gridTemplateColumns: '180px repeat(12, minmax(65px, 1fr))' }}>
          <div className="p-3 text-left border-r border-slate-800 font-bold text-slate-200">
            Space ({selectedDate})
          </div>
          {hourSlots.map((hour) => (
            <div
              key={hour}
              data-testid={`hour-slot-header-${hour}`}
              className="p-3 text-center border-r border-slate-800/60 font-mono text-slate-300"
            >
              {hour}
            </div>
          ))}
        </div>

        {/* Space rows */}
        <div className="divide-y divide-slate-800/80">
          {spaces.map((space) => (
            <div
              key={space.id}
              data-testid={`space-row-${space.id}`}
              className="grid items-stretch hover:bg-slate-800/30 transition-colors"
              style={{ gridTemplateColumns: '180px repeat(12, minmax(65px, 1fr))' }}
            >
              {/* Space Name & Type */}
              <div className="p-3 border-r border-slate-800 flex items-center justify-between gap-2 bg-slate-900/60">
                <span className="font-semibold text-sm text-slate-100 truncate" title={space.code}>
                  {space.code}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded uppercase font-bold tracking-wider bg-slate-800 text-slate-400">
                  {space.type}
                </span>
              </div>

              {/* Hourly Slot Cells */}
              {hourSlots.map((hour) => {
                const status = space.slots[hour] || 'available';
                const isAvailable = status === 'available';
                const bookerName = space.bookerNames ? space.bookerNames[hour] : null;

                return (
                  <div
                    key={`${space.id}-${hour}`}
                    data-testid={`slot-${space.id}-${hour}`}
                    data-slot-hour={hour}
                    data-status={status}
                    onClick={() => {
                      if (onSlotClick && isAvailable) {
                        onSlotClick(space.id, hour, space.type);
                      }
                    }}
                    title={`${space.code} (${hour} - ${Number(hour.slice(0, 2)) + 1}:00): ${status}${bookerName ? ` by ${bookerName}` : ''}`}
                    className={`p-2 border-r border-slate-800/50 flex items-center justify-center transition-all select-none ${
                      isAvailable
                        ? 'bg-emerald-950/20 hover:bg-emerald-800/40 text-emerald-400 cursor-pointer'
                        : 'bg-red-950/30 text-red-400 cursor-not-allowed'
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        isAvailable ? 'bg-emerald-500' : 'bg-red-500 ring-2 ring-red-500/20'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
