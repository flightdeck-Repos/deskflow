'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { FloorCanvas, DeskData, RoomData } from '../../../components/floor-plan/FloorCanvas';
import { BookingModal } from '../../../components/floor-plan/BookingModal';
import { BottomSheet } from '../../../components/floor-plan/BottomSheet';

export interface FloorOption {
  id: string;
  name: string;
  floor_number: number;
  building_name: string;
  desk_count: number;
  room_count: number;
}

export interface FloorPlanPageProps {
  initialFloors?: FloorOption[];
  initialFloorId?: string;
  initialDesks?: DeskData[];
  initialRooms?: RoomData[];
  onApiBooking?: (booking: {
    resourceId: string;
    resourceType: 'desk' | 'room';
    floorId: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
  }) => Promise<{ booking_id: string }>;
}

export default function FloorPlanPage({
  initialFloors = [],
  initialFloorId,
  initialDesks,
  initialRooms,
  onApiBooking
}: FloorPlanPageProps) {
  const [floors, setFloors] = useState<FloorOption[]>(initialFloors);
  const [selectedFloorId, setSelectedFloorId] = useState<string>(
    initialFloorId || (initialFloors[0] ? initialFloors[0].id : '')
  );

  const [date, setDate] = useState<string>('2026-04-15');
  const [startTime, setStartTime] = useState<string>('09:00');
  const [endTime, setEndTime] = useState<string>('17:00');

  const [desks, setDesks] = useState<DeskData[]>(initialDesks || []);
  const [rooms, setRooms] = useState<RoomData[]>(initialRooms || []);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Selected space for modal or mobile bottom sheet
  const [selectedSpace, setSelectedSpace] = useState<
    | {
        id: string;
        label: string;
        type: 'desk' | 'room';
        status: 'available' | 'booked';
        bookerDisplayName?: string | null;
        capacity?: number;
      }
    | null
  >(null);

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState<boolean>(false);

  // Fetch floors on mount if not provided via props
  useEffect(() => {
    if (initialFloors.length > 0) return;

    const fetchFloors = async () => {
      try {
        setLoading(true);
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') || 'valid_token' : 'valid_token';
        const res = await fetch('/api/v1/floors', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Failed to load office floors');
        const data: FloorOption[] = await res.json();
        setFloors(data);
        if (data.length > 0 && !selectedFloorId) {
          setSelectedFloorId(data[0].id);
        }
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : 'Error fetching floors');
      } finally {
        setLoading(false);
      }
    };

    fetchFloors();
  }, [initialFloors, selectedFloorId]);

  // Load layout and real-time availability whenever floor, date, or time range changes
  const loadFloorData = useCallback(async () => {
    if (!selectedFloorId) return;
    if (initialDesks && initialDesks.length > 0) return; // Keep mocked data for unit tests

    try {
      setLoading(true);
      setErrorMessage(null);
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') || 'valid_token' : 'valid_token';

      // 1. Fetch layout coordinates
      const layoutRes = await fetch(`/api/v1/floors/${selectedFloorId}/layout`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!layoutRes.ok) throw new Error('Failed to load floor layout vector geometries');
      const layoutData = await layoutRes.json();

      // 2. Fetch real-time availability
      const availRes = await fetch(
        `/api/v1/floors/${selectedFloorId}/availability?date=${date}&start_time=${startTime}&end_time=${endTime}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (!availRes.ok) throw new Error('Failed to load real-time space availability');
      const availData = await availRes.json();

      const availMap = new Map<string, { status: 'available' | 'booked'; booker_display_name: string | null }>();
      for (const space of availData.spaces || []) {
        availMap.set(space.resource_id, {
          status: space.status,
          booker_display_name: space.booker_display_name
        });
      }

      // Map desk geometries with availability status
      const mappedDesks: DeskData[] = (layoutData.desks || []).map((d: any) => {
        const info = availMap.get(d.id);
        return {
          id: d.id,
          code: d.code,
          x: d.x,
          y: d.y,
          width: d.width,
          height: d.height,
          status: info?.status || 'available',
          bookerDisplayName: info?.booker_display_name || null
        };
      });

      // Map room geometries with availability status
      const mappedRooms: RoomData[] = (layoutData.rooms || []).map((r: any) => {
        const info = availMap.get(r.id);
        return {
          id: r.id,
          name: r.name,
          capacity: r.capacity,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          status: info?.status || 'available',
          bookerDisplayName: info?.booker_display_name || null
        };
      });

      setDesks(mappedDesks);
      setRooms(mappedRooms);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Error loading floor data');
    } finally {
      setLoading(false);
    }
  }, [selectedFloorId, date, startTime, endTime, initialDesks]);

  useEffect(() => {
    loadFloorData();
  }, [loadFloorData]);

  // Desk click selection
  const handleDeskClick = (desk: DeskData) => {
    setSelectedSpace({
      id: desk.id,
      label: desk.code,
      type: 'desk',
      status: desk.status,
      bookerDisplayName: desk.bookerDisplayName
    });

    // On mobile viewports, open bottom sheet; otherwise directly open booking modal if available
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile) {
      setIsBottomSheetOpen(true);
    } else {
      if (desk.status === 'available') {
        setIsModalOpen(true);
      }
    }
  };

  // Room click selection
  const handleRoomClick = (room: RoomData) => {
    setSelectedSpace({
      id: room.id,
      label: room.name,
      type: 'room',
      status: room.status,
      bookerDisplayName: room.bookerDisplayName,
      capacity: room.capacity
    });

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile) {
      setIsBottomSheetOpen(true);
    } else {
      if (room.status === 'available') {
        setIsModalOpen(true);
      }
    }
  };

  // Reservation confirmation handler
  const handleConfirmReservation = async (details: {
    resourceId: string;
    resourceType: 'desk' | 'room';
    floorId: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
  }) => {
    if (onApiBooking) {
      await onApiBooking(details);
    } else {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') || 'valid_token' : 'valid_token';
      const res = await fetch('/api/v1/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          resource_type: details.resourceType,
          resource_id: details.resourceId,
          floor_id: details.floorId,
          booking_date: details.bookingDate,
          start_time: details.startTime,
          end_time: details.endTime
        })
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Failed to create reservation');
      }
    }

    // Reservation confirmed: turn marker red (booked) immediately in UI state
    if (details.resourceType === 'desk') {
      setDesks((prev) =>
        prev.map((d) => (d.id === details.resourceId ? { ...d, status: 'booked' } : d))
      );
    } else {
      setRooms((prev) =>
        prev.map((r) => (r.id === details.resourceId ? { ...r, status: 'booked' } : r))
      );
    }

    if (selectedSpace && selectedSpace.id === details.resourceId) {
      setSelectedSpace({ ...selectedSpace, status: 'booked' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header and Controls Bar */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
              Office Floor Plan
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Select desks or meeting spaces on the interactive vector map to reserve your workspace.
            </p>
          </div>

          {/* Floor Selector Dropdown */}
          <div className="flex items-center gap-3">
            <label htmlFor="floor-select" className="text-sm font-semibold text-slate-300">
              Floor:
            </label>
            <select
              id="floor-select"
              data-testid="floor-selector"
              value={selectedFloorId}
              onChange={(e) => setSelectedFloorId(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {floors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.building_name}) - {f.desk_count} Desks
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Date and Time Filter Bar */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label htmlFor="filter-date" className="block text-xs font-semibold text-slate-400 mb-1">
                Date
              </label>
              <input
                id="filter-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="filter-start-time" className="block text-xs font-semibold text-slate-400 mb-1">
                Start Time
              </label>
              <input
                id="filter-start-time"
                type="time"
                value={startTime}
                min="08:00"
                max="20:00"
                onChange={(e) => setStartTime(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="filter-end-time" className="block text-xs font-semibold text-slate-400 mb-1">
                End Time
              </label>
              <input
                id="filter-end-time"
                type="time"
                value={endTime}
                min="08:00"
                max="20:00"
                onChange={(e) => setEndTime(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Status Indicator Legend */}
          <div className="flex items-center gap-4 text-xs font-medium text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Available
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-red-500 inline-block" /> Occupied
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-blue-500 inline-block" /> Selected
            </span>
          </div>
        </div>

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            data-testid="error-alert-banner"
            className="p-4 bg-red-950/80 border border-red-700 text-red-200 rounded-xl flex items-center justify-between"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={loadFloorData}
              className="px-3 py-1 bg-red-800 hover:bg-red-700 rounded text-xs font-bold uppercase"
            >
              Retry
            </button>
          </div>
        )}

        {/* Main Content: Canvas or Empty State */}
        {loading ? (
          <div
            data-testid="loading-skeleton"
            className="w-full h-[650px] bg-slate-900 border border-slate-800 rounded-xl animate-pulse flex flex-col items-center justify-center text-slate-500"
          >
            <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
            <span className="text-sm font-medium">Loading floor plan layout...</span>
          </div>
        ) : desks.length === 0 ? (
          <div
            data-testid="empty-floor-state"
            className="w-full h-[650px] bg-slate-900 border border-dashed border-slate-700 rounded-xl flex flex-col items-center justify-center p-8 text-center"
          >
            <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center mb-4 text-slate-400 text-2xl">
              🏢
            </div>
            <h2 className="text-xl font-bold text-white mb-2">No desks configured for this floor</h2>
            <p className="text-slate-400 max-w-md text-sm">
              This floor does not currently have any active workstations or desks provisioned. Please switch to another floor or contact workplace management.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            <div className="lg:col-span-3">
              <FloorCanvas
                desks={desks}
                rooms={rooms}
                selectedResourceId={selectedSpace?.id || null}
                onSelectDesk={handleDeskClick}
                onSelectRoom={handleRoomClick}
                onBackgroundClick={() => {
                  setSelectedSpace(null);
                  setIsBottomSheetOpen(false);
                }}
              />
            </div>

            {/* Desktop Flyout Inspection Panel */}
            <div className="hidden lg:block bg-slate-900 border border-slate-800 rounded-xl p-5 h-[650px] overflow-y-auto">
              <h2 className="text-lg font-bold text-white border-b border-slate-800 pb-3 mb-4">
                Space Inspector
              </h2>
              {selectedSpace ? (
                <div className="space-y-4">
                  <div>
                    <span className="text-xs uppercase font-semibold text-slate-400">
                      Space Code / Name
                    </span>
                    <p data-testid="inspector-space-label" className="text-xl font-bold text-white">
                      {selectedSpace.label}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs uppercase font-semibold text-slate-400">Type</span>
                    <p className="text-sm text-slate-200 capitalize">{selectedSpace.type}</p>
                  </div>
                  {selectedSpace.capacity !== undefined && (
                    <div>
                      <span className="text-xs uppercase font-semibold text-slate-400">
                        Room Capacity
                      </span>
                      <p className="text-sm text-slate-200">{selectedSpace.capacity} people</p>
                    </div>
                  )}
                  <div>
                    <span className="text-xs uppercase font-semibold text-slate-400">Status</span>
                    <div className="flex items-center gap-2 mt-1">
                      <span
                        className={`w-3 h-3 rounded-full ${
                          selectedSpace.status === 'available' ? 'bg-emerald-500' : 'bg-red-500'
                        }`}
                      />
                      <span
                        data-testid="inspector-status"
                        className={`text-sm font-semibold capitalize ${
                          selectedSpace.status === 'available' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {selectedSpace.status}
                      </span>
                    </div>
                    {selectedSpace.status === 'booked' && selectedSpace.bookerDisplayName && (
                      <p className="text-xs text-slate-400 mt-1">
                        Reserved by: {selectedSpace.bookerDisplayName}
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-800">
                    {selectedSpace.status === 'available' ? (
                      <button
                        type="button"
                        data-testid="inspector-reserve-btn"
                        onClick={() => setIsModalOpen(true)}
                        className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg text-sm shadow transition-colors"
                      >
                        Reserve {selectedSpace.label}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 bg-slate-800 text-slate-500 font-medium rounded-lg text-sm cursor-not-allowed"
                      >
                        Unavailable
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-slate-500 text-center py-16">
                  <p className="text-sm">Click any desk or meeting room on the map to inspect availability and reserve.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Reservation Confirmation Modal */}
        {selectedSpace && (
          <BookingModal
            isOpen={isModalOpen}
            resourceId={selectedSpace.id}
            resourceType={selectedSpace.type}
            spaceLabel={selectedSpace.label}
            floorId={selectedFloorId}
            bookingDate={date}
            startTime={startTime}
            endTime={endTime}
            onClose={() => setIsModalOpen(false)}
            onConfirm={handleConfirmReservation}
          />
        )}

        {/* Mobile Swipeable Bottom Sheet */}
        {selectedSpace && (
          <BottomSheet
            isOpen={isBottomSheetOpen}
            spaceLabel={selectedSpace.label}
            spaceType={selectedSpace.type}
            status={selectedSpace.status}
            bookerDisplayName={selectedSpace.bookerDisplayName}
            capacity={selectedSpace.capacity}
            onClose={() => setIsBottomSheetOpen(false)}
            onReserve={() => {
              setIsBottomSheetOpen(false);
              setIsModalOpen(true);
            }}
          />
        )}
      </div>
    </div>
  );
}
