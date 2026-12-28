import React from 'react';

export interface DatePickerBarProps {
  selectedDate: string; // YYYY-MM-DD
  onDateChange: (date: string) => void;
  selectedFloorId: string;
  floors: Array<{ id: string; name: string }>;
  onFloorChange: (floorId: string) => void;
  minDate?: string;
  maxDate?: string;
}

export const DatePickerBar: React.FC<DatePickerBarProps> = ({
  selectedDate,
  onDateChange,
  selectedFloorId,
  floors,
  onFloorChange,
  minDate,
  maxDate
}) => {
  const handlePrevDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() - 1);
    const newDateStr = d.toISOString().slice(0, 10);
    if (!minDate || newDateStr >= minDate) {
      onDateChange(newDateStr);
    }
  };

  const handleNextDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 1);
    const newDateStr = d.toISOString().slice(0, 10);
    if (!maxDate || newDateStr <= maxDate) {
      onDateChange(newDateStr);
    }
  };

  const handleToday = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    onDateChange(todayStr);
  };

  return (
    <div
      data-testid="date-picker-bar"
      className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex items-center gap-3">
        <label htmlFor="calendar-floor-select" className="text-sm font-semibold text-slate-300">
          Floor:
        </label>
        <select
          id="calendar-floor-select"
          data-testid="calendar-floor-select"
          value={selectedFloorId}
          onChange={(e) => onFloorChange(e.target.value)}
          className="bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {floors.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="prev-date-btn"
          onClick={handlePrevDay}
          className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm transition-colors"
          aria-label="Previous day"
        >
          &larr;
        </button>

        <input
          type="date"
          data-testid="calendar-date-input"
          value={selectedDate}
          min={minDate}
          max={maxDate}
          onChange={(e) => onDateChange(e.target.value)}
          className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        />

        <button
          type="button"
          data-testid="next-date-btn"
          onClick={handleNextDay}
          className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm transition-colors"
          aria-label="Next day"
        >
          &rarr;
        </button>

        <button
          type="button"
          data-testid="today-date-btn"
          onClick={handleToday}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium transition-colors"
        >
          Today
        </button>
      </div>
    </div>
  );
};
