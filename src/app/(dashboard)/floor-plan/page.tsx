'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { FloorCanvas, DeskData, RoomData } from '../../../components/floor-plan/FloorCanvas';
import { BookingModal } from '../../../components/floor-plan/BookingModal';
import { BottomSheet } from '../../../components/floor-plan/BottomSheet';
import Header from '../../../components/Header';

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
  authToken?: string | null;
  onApiBooking?: (booking: {
    resourceId: string;
    resourceType: 'desk' | 'room';
    floorId: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
  }) => Promise<{ booking_id: string }>;
  onSignOut?: () => void | Promise<void>;
}

export default function FloorPlanPage({
  initialFloors = [],
  initialFloorId,
  initialDesks,
  initialRooms,
  authToken,
  onApiBooking,
  onSignOut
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

  // Maintain all workspace data retrieved from /api/workspace
  const [allDesks, setAllDesks] = useState<DeskData[]>(initialDesks || []);
  const [allRooms, setAllRooms] = useState<RoomData[]>(initialRooms || []);

  const getEffectiveToken = useCallback(() => {
    if (authToken !== undefined) return authToken || '';
    if (typeof window !== 'undefined') {
      return localStorage.getItem('token') || '';
    }
    return '';
  }, [authToken]);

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

  // Primary loader: load workspace data from GET /api/workspace (or fallback /api/v1/floors)
  useEffect(() => {
    if (initialFloors.length > 0 && initialDesks && initialDesks.length > 0) return;

    const fetchWorkspace = async () => {
      try {
        setLoading(true);
        setErrorMessage(null);
        const token = getEffectiveToken();
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        // Attempt fetching GET /api/workspace
        const wsRes = await fetch('/api/workspace', { credentials: 'include', headers });

        if (wsRes.ok) {
          const data = await wsRes.json();
          const loadedFloors: FloorOption[] = (data.floors || []).map((f: any) => ({
            id: f.id,
            name: f.name,
            floor_number: f.floor_number ?? f.level,
            building_name: f.building_name || '',
            desk_count: (data.desks || []).filter((d: any) => d.floor_id === f.id).length,
            room_count: (data.rooms || []).filter((r: any) => r.floor_id === f.id).length
          }));

          const loadedDesks: DeskData[] = (data.desks || []).map((d: any) => ({
            id: d.id,
            floor_id: d.floor_id,
            code: d.code,
            zone: d.zone,
            status: d.status === 'booked' ? 'booked' : 'available',
            x: d.x_pos ?? d.x ?? 50,
            y: d.y_pos ?? d.y ?? 100,
            width: d.width ?? 40,
            height: d.height ?? 40,
            bookerDisplayName: null
          }));

          const loadedRooms: RoomData[] = (data.rooms || []).map((r: any) => ({
            id: r.id,
            floor_id: r.floor_id,
            name: r.name,
            capacity: r.capacity,
            room_type: r.room_type || 'MEETING',
            status: 'available',
            x: r.x_pos ?? r.x ?? 300,
            y: r.y_pos ?? r.y ?? 100,
            width: r.width ?? 100,
            height: r.height ?? 100,
            bookerDisplayName: null
          }));

          setFloors(loadedFloors);
          setAllDesks(loadedDesks);
          setAllRooms(loadedRooms);

          const defaultFloorId = loadedFloors[0]?.id || '';
          setSelectedFloorId((prev) => (prev ? prev : defaultFloorId));

          const activeFloorId = selectedFloorId || defaultFloorId;
          setDesks(loadedDesks.filter((d: any) => !d.floor_id || d.floor_id === activeFloorId));
          setRooms(loadedRooms.filter((r: any) => !r.floor_id || r.floor_id === activeFloorId));
          return;
        }

        // Fallback to /api/v1/floors if /api/workspace returns error
        const res = await fetch('/api/v1/floors', { headers });
        if (!res.ok) throw new Error('Failed to load office floors');
        const fallbackFloors: FloorOption[] = await res.json();
        setFloors(fallbackFloors);
        if (fallbackFloors.length > 0 && !selectedFloorId) {
          setSelectedFloorId(fallbackFloors[0].id);
        }
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load workspace data');
      } finally {
        setLoading(false);
      }
    };

    fetchWorkspace();
  }, [initialFloors, initialDesks, getEffectiveToken]);

  // Update floor-specific desks and rooms when selectedFloorId changes
  useEffect(() => {
    if (allDesks.length > 0) {
      setDesks(allDesks.filter((d: any) => !d.floor_id || d.floor_id === selectedFloorId));
      setRooms(allRooms.filter((r: any) => !r.floor_id || r.floor_id === selectedFloorId));
    }
  }, [selectedFloorId, allDesks, allRooms]);

  const handleDeskClick = (desk: DeskData) => {
    setSelectedSpace({
      id: desk.id,
      label: desk.code,
      type: 'desk',
      status: desk.status,
      bookerDisplayName: desk.bookerDisplayName
    });

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile) {
      setIsBottomSheetOpen(true);
    } else {
      if (desk.status === 'available') {
        setIsModalOpen(true);
      }
    }
  };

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
      const token = getEffectiveToken();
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

    if (details.resourceType === 'desk') {
      setDesks((prev) =>
        prev.map((d) => (d.id === details.resourceId ? { ...d, status: 'booked' } : d))
      );
      setAllDesks((prev) =>
        prev.map((d) => (d.id === details.resourceId ? { ...d, status: 'booked' } : d))
      );
    } else {
      setRooms((prev) =>
        prev.map((r) => (r.id === details.resourceId ? { ...r, status: 'booked' } : r))
      );
      setAllRooms((prev) =>
        prev.map((r) => (r.id === details.resourceId ? { ...r, status: 'booked' } : r))
      );
    }

    if (selectedSpace && selectedSpace.id === details.resourceId) {
      setSelectedSpace({ ...selectedSpace, status: 'booked' });
    }
  };

  const handleSignOut = async () => {
    if (onSignOut) {
      await onSignOut();
      return;
    }

    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token');
        window.location.href = '/login';
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Header onSignOut={handleSignOut} />

      <main className="flex-1 p-4 md:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                Office Floor Plan
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Select desks or meeting spaces on the interactive vector map to reserve your workspace.
              </p>
            </div>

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
                    {f.name} {f.building_name ? `(${f.building_name})` : ''} - {f.desk_count} Desks
                  </option>
                ))}
              </select>
            </div>
          </header>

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

          {errorMessage && (
            <div
              role="alert"
              data-testid="error-alert-banner"
              className="p-4 bg-red-950/80 border border-red-700 text-red-200 rounded-xl flex items-center justify-between"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                }}
                className="px-3 py-1 bg-red-800 hover:bg-red-700 rounded text-xs font-bold uppercase"
              >
                Retry
              </button>
            </div>
          )}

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
      </main>
    </div>
  );
}
