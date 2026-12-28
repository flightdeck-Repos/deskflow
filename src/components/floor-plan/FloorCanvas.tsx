import React, { useRef, useState, useCallback, useId } from 'react';
import { DeskNode } from './DeskNode';
import { RoomNode } from './RoomNode';

export interface DeskData {
  id: string;
  code: string;
  x: number;
  y: number;
  width: number;
  height: number;
  status: 'available' | 'booked';
  bookerDisplayName?: string | null;
}

export interface RoomData {
  id: string;
  name: string;
  capacity: number;
  x: number;
  y: number;
  width: number;
  height: number;
  status: 'available' | 'booked';
  bookerDisplayName?: string | null;
}

export interface FloorCanvasProps {
  width?: number;
  height?: number;
  desks: DeskData[];
  rooms: RoomData[];
  selectedResourceId: string | null;
  onSelectDesk: (desk: DeskData) => void;
  onSelectRoom: (room: RoomData) => void;
  onBackgroundClick?: () => void;
}

export const FloorCanvas: React.FC<FloorCanvasProps> = ({
  width = 1200,
  height = 800,
  desks,
  rooms,
  selectedResourceId,
  onSelectDesk,
  onSelectRoom,
  onBackgroundClick
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const patternId = useId();

  // Transform state for pan and zoom
  const [scale, setScale] = useState<number>(1);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Touch tracking for pinch-to-zoom and touch pan
  const touchDistanceRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Mouse pan handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDragging) return;
      setPosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
    },
    [isDragging, dragStart]
  );

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Zoom controls
  const handleZoomIn = () => {
    setScale((prev) => Math.min(prev * 1.25, 4));
  };

  const handleZoomOut = () => {
    setScale((prev) => Math.max(prev / 1.25, 0.4));
  };

  const handleReset = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  // Touch handling for mobile pinch-to-zoom and pan
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartPosRef.current = {
        x: e.touches[0].clientX - position.x,
        y: e.touches[0].clientY - position.y
      };
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchDistanceRef.current = Math.hypot(dx, dy);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setPosition({
        x: e.touches[0].clientX - touchStartPosRef.current.x,
        y: e.touches[0].clientY - touchStartPosRef.current.y
      });
    } else if (e.touches.length === 2 && touchDistanceRef.current !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const newDist = Math.hypot(dx, dy);
      const ratio = newDist / touchDistanceRef.current;
      setScale((prev) => Math.min(Math.max(prev * ratio, 0.4), 4));
      touchDistanceRef.current = newDist;
    }
  };

  const handleTouchEnd = () => {
    touchDistanceRef.current = null;
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[650px] overflow-hidden bg-slate-900 border border-slate-700 rounded-xl select-none"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      data-testid="floor-canvas-container"
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
    >
      {/* Zoom / Pan Toolbar */}
      <div className="absolute top-4 right-4 z-10 flex flex-col gap-2 bg-slate-800/90 backdrop-blur border border-slate-700 p-2 rounded-lg shadow-lg">
        <button
          type="button"
          onClick={handleZoomIn}
          className="w-8 h-8 flex items-center justify-center bg-slate-700 hover:bg-slate-600 text-white font-bold rounded"
          aria-label="Zoom In"
          data-testid="zoom-in-button"
        >
          +
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          className="w-8 h-8 flex items-center justify-center bg-slate-700 hover:bg-slate-600 text-white font-bold rounded"
          aria-label="Zoom Out"
          data-testid="zoom-out-button"
        >
          -
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="w-8 h-8 flex items-center justify-center bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold rounded"
          aria-label="Reset View"
          data-testid="reset-view-button"
        >
          1:1
        </button>
      </div>

      {/* SVG Canvas */}
      <svg
        data-testid="floor-svg"
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-full pointer-events-auto"
        onClick={() => {
          if (onBackgroundClick) onBackgroundClick();
        }}
      >
        <defs>
          <pattern id={patternId} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1E293B" strokeWidth="1" />
          </pattern>
        </defs>

        <g
          data-testid="canvas-transform-group"
          transform={`translate(${position.x}, ${position.y}) scale(${scale})`}
        >
          {/* Architectural floor grid and outline */}
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            fill={`url(#${patternId})`}
            stroke="#334155"
            strokeWidth="3"
            rx="12"
          />

          {/* Meeting Rooms Layer */}
          {rooms.map((room) => (
            <RoomNode
              key={room.id}
              id={room.id}
              name={room.name}
              capacity={room.capacity}
              x={room.x}
              y={room.y}
              width={room.width}
              height={room.height}
              status={room.status}
              isSelected={selectedResourceId === room.id}
              onClick={() => onSelectRoom(room)}
            />
          ))}

          {/* Desks Layer */}
          {desks.map((desk) => (
            <DeskNode
              key={desk.id}
              id={desk.id}
              code={desk.code}
              x={desk.x}
              y={desk.y}
              width={desk.width}
              height={desk.height}
              status={desk.status}
              isSelected={selectedResourceId === desk.id}
              onClick={() => onSelectDesk(desk)}
            />
          ))}
        </g>
      </svg>
    </div>
  );
};
